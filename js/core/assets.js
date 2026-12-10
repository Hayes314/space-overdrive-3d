// Procedural textures & shared materials — no external art assets.
import * as THREE from '../../vendor/three.module.js';

let cache = null;

function canvas2d(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function glowTexture() {
  const [c, g] = canvas2d(128, 128);
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.18, 'rgba(255,255,255,0.85)');
  grd.addColorStop(0.45, 'rgba(255,255,255,0.28)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function sparkTexture() {
  const [c, g] = canvas2d(64, 64);
  g.translate(32, 32);
  g.fillStyle = '#fff';
  for (let i = 0; i < 4; i++) {
    g.rotate(Math.PI / 4);
    const grd = g.createLinearGradient(0, 0, 0, -30);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(-2.2, 0);
    g.lineTo(2.2, 0);
    g.lineTo(0, -30);
    g.closePath();
    g.fill();
  }
  return new THREE.CanvasTexture(c);
}

function nebulaTexture(seed = 1) {
  const [c, g] = canvas2d(512, 512);
  const rnd = (() => {
    let s = seed * 9301 + 49297;
    return () => {
      s = (s * 9301 + 49297) % 233280;
      return s / 233280;
    };
  })();
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 16; i++) {
    const x = 80 + rnd() * 352;
    const y = 80 + rnd() * 352;
    const r = 40 + rnd() * 150;
    const hue = 240 + rnd() * 120;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, `hsla(${hue}, 90%, 68%, ${0.1 + rnd() * 0.12})`);
    grd.addColorStop(0.5, `hsla(${hue}, 90%, 55%, ${0.04 + rnd() * 0.07})`);
    grd.addColorStop(1, 'hsla(0,0%,0%,0)');
    g.fillStyle = grd;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // faint dust filaments
  g.strokeStyle = 'rgba(180,200,255,0.05)';
  for (let i = 0; i < 24; i++) {
    g.beginPath();
    g.lineWidth = 1 + rnd() * 3;
    g.moveTo(rnd() * 512, rnd() * 512);
    g.bezierCurveTo(rnd() * 512, rnd() * 512, rnd() * 512, rnd() * 512, rnd() * 512, rnd() * 512);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function planetTexture() {
  const [c, g] = canvas2d(512, 256);
  const bg = g.createLinearGradient(0, 0, 0, 256);
  bg.addColorStop(0, '#1b2140');
  bg.addColorStop(0.35, '#2c2a58');
  bg.addColorStop(0.55, '#5b3a6e');
  bg.addColorStop(0.72, '#3a2d5e');
  bg.addColorStop(1, '#141a33');
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 256);
  let y = 0;
  while (y < 256) {
    const h = 2 + Math.random() * 14;
    const light = Math.random() > 0.5;
    g.fillStyle = light ? `rgba(160,180,255,${0.03 + Math.random() * 0.06})` : `rgba(20,10,40,${0.06 + Math.random() * 0.1})`;
    g.fillRect(0, y, 512, h);
    y += h;
  }
  for (let i = 0; i < 40; i++) {
    g.beginPath();
    g.ellipse(Math.random() * 512, 30 + Math.random() * 196, 20 + Math.random() * 90, 2 + Math.random() * 7, 0, 0, Math.PI * 2);
    g.fillStyle = `rgba(255,150,220,${0.015 + Math.random() * 0.04})`;
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function ringTexture() {
  const [c, g] = canvas2d(512, 64);
  g.clearRect(0, 0, 512, 64);
  for (let i = 0; i < 200; i++) {
    const x = Math.random() * 512;
    const w = 1 + Math.random() * 8;
    const a = Math.random() * 0.14;
    g.fillStyle = `rgba(${180 + Math.random() * 60},${160 + Math.random() * 50},${220},${a})`;
    g.fillRect(x, 0, w, 64);
  }
  return new THREE.CanvasTexture(c);
}

export function assets() {
  if (cache) return cache;
  cache = {
    glow: glowTexture(),
    spark: sparkTexture(),
    nebula: [nebulaTexture(3), nebulaTexture(11), nebulaTexture(29)],
    planet: planetTexture(),
    ring: ringTexture(),
  };
  return cache;
}

/** Additive glow sprite for bolts, blips, muzzle flashes. */
export function glowSprite(color = 0x66e0ff, scale = 2, opacity = 0.9) {
  const mat = new THREE.SpriteMaterial({
    map: assets().glow,
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
  });
  const s = new THREE.Sprite(mat);
  s.scale.set(scale, scale, 1);
  return s;
}

export function disposeObject(root) {
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) m.dispose();
    }
  });
}
