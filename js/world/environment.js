// Deep-space environment: starfield, nebulae, gas giant, boundary rings, dust.
import * as THREE from '../../vendor/three.module.js';
import { assets } from '../core/assets.js';
import { CONFIG } from '../config.js';

export class Environment {
  constructor(scene, quality = 'high') {
    this.scene = scene;
    this.quality = quality;
    this.sky = new THREE.Group();
    this.sky.matrixAutoUpdate = true;
    scene.add(this.sky);

    this._buildLights();
    this._buildStars(quality);
    this._buildNebulae();
    this._buildPlanet();
    this._buildBoundary();
    this._buildDust();
    this.time = 0;
  }

  _buildLights() {
    const hemi = new THREE.HemisphereLight(0x3355aa, 0x1a0b2e, 1.35);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight(0x88bbff, 1.15);
    key.position.set(-1, 0.6, -0.4);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xff4f9a, 0.7);
    rim.position.set(1, -0.3, 0.4);
    this.scene.add(rim);
    const playerLight = new THREE.PointLight(0x66dfff, 2.4, 260, 1.4);
    playerLight.position.set(0, 0, 0);
    this.playerLight = playerLight;
    this.scene.add(playerLight);
  }

  _buildStars(quality) {
    const layers = [
      { n: 2600, r: [1800, 2600], size: 3.4, color: 0xffffff, op: 0.85 },
      { n: 2200, r: [2600, 3600], size: 2.2, color: 0x9fd8ff, op: 0.65 },
      { n: 1600, r: [3600, 4600], size: 1.6, color: 0xffb3e6, op: 0.45 },
    ];
    const count = quality === 'low' ? 0.55 : quality === 'medium' ? 0.78 : 1;
    for (const L of layers) {
      const n = Math.floor(L.n * count);
      const pos = new Float32Array(n * 3);
      const col = new Float32Array(n * 3);
      const c = new THREE.Color(L.color);
      for (let i = 0; i < n; i++) {
        const dir = new THREE.Vector3(
          Math.random() * 2 - 1,
          Math.random() * 2 - 1,
          Math.random() * 2 - 1
        ).normalize();
        const r = L.r[0] + Math.random() * (L.r[1] - L.r[0]);
        pos[i * 3] = dir.x * r;
        pos[i * 3 + 1] = dir.y * r;
        pos[i * 3 + 2] = dir.z * r;
        const tint = 0.72 + Math.random() * 0.28;
        col[i * 3] = c.r * tint;
        col[i * 3 + 1] = c.g * tint;
        col[i * 3 + 2] = c.b * tint;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const mat = new THREE.PointsMaterial({
        size: L.size,
        map: assets().glow,
        vertexColors: true,
        transparent: true,
        opacity: L.op,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: false,
      });
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      this.sky.add(pts);
    }
  }

  _buildNebulae() {
    this.mode = 'finite';
    const data = [
      { p: [-2600, 500, -3400], s: 4200, c: 0x7a3cff, o: 0.5, t: 0 },
      { p: [3000, -900, -2800], s: 3600, c: 0xff2f8a, o: 0.38, t: 1 },
      { p: [-1200, -1600, 3000], s: 3800, c: 0x1fa8ff, o: 0.32, t: 2 },
    ];
    this.nebulae = [];
    this._nebulaBase = data.map((d) => new THREE.Vector3(...d.p));
    for (const d of data) {
      const mat = new THREE.SpriteMaterial({
        map: assets().nebula[d.t],
        color: d.c,
        transparent: true,
        opacity: d.o,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
      });
      const spr = new THREE.Sprite(mat);
      spr.position.set(...d.p);
      spr.scale.set(d.s, d.s, 1);
      spr.renderOrder = -10;
      this.scene.add(spr);
      this.nebulae.push(spr);
    }
  }

  _buildPlanet() {
    const group = new THREE.Group();
    group.position.set(-1500, 420, -2500);
    const R = 520;
    const planetMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: assets().planet },
        uLight: { value: new THREE.Vector3(-0.55, 0.32, 0.77).normalize() },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormalW;
        varying vec3 vWorld;
        void main() {
          vUv = uv;
          vNormalW = normalize(mat3(modelMatrix) * normal);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform vec3 uLight;
        varying vec2 vUv;
        varying vec3 vNormalW;
        varying vec3 vWorld;
        void main() {
          vec3 base = texture2D(uMap, vUv).rgb;
          vec3 n = normalize(vNormalW);
          float diff = max(dot(n, uLight), 0.0);
          float wrap = 0.10 + 1.02 * pow(diff, 0.7);
          vec3 col = base * wrap;
          vec3 viewDir = normalize(cameraPosition - vWorld);
          float fres = pow(1.0 - max(dot(n, viewDir), 0.0), 2.4);
          col += vec3(0.32, 0.2, 0.72) * fres * 0.85;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    const planet = new THREE.Mesh(new THREE.SphereGeometry(R, 56, 36), planetMat);
    group.add(planet);

    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: assets().glow,
        color: 0x8f6dff,
        transparent: true,
        opacity: 0.5,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
      })
    );
    halo.scale.set(R * 4.6, R * 4.6, 1);
    halo.position.z = -30;
    group.add(halo);

    // custom radial ring geometry (u = across the ring, v = around)
    const seg = 180;
    const pos = [];
    const uv = [];
    const idx = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      for (let j = 0; j < 2; j++) {
        const r = j === 0 ? R * 1.42 : R * 2.34;
        pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
        uv.push(j, i / seg);
      }
    }
    for (let i = 0; i < seg; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    rg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    rg.setIndex(idx);
    const ring = new THREE.Mesh(
      rg,
      new THREE.MeshBasicMaterial({
        map: assets().ring,
        color: 0xb9a6ff,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    ring.rotation.z = 0.32;
    ring.rotation.x = 0.12;
    group.add(ring);
    this.scene.add(group);
    this.planet = group;
  }

  setMode(mode) {
    this.mode = mode === 'infinite' ? 'infinite' : 'finite';
    if (this.boundary) this.boundary.visible = this.mode !== 'infinite';
    if (this.planet) this.planet.visible = this.mode !== 'infinite';
    if (this.mode !== 'infinite' && this.nebulae && this._nebulaBase) {
      for (let i = 0; i < this.nebulae.length; i++) {
        this.nebulae[i].position.copy(this._nebulaBase[i]);
      }
    }
  }

  _buildBoundary() {
    const g = new THREE.Group();
    const R = CONFIG.arenaRadius;
    const shell = new THREE.LineSegments(
      new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(R, 2)),
      new THREE.LineBasicMaterial({
        color: 0x2ea6d6,
        transparent: true,
        opacity: 0.055,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    g.add(shell);

    // sparse boundary beacons at the vertices of a coarse icosahedron
    const ico = new THREE.IcosahedronGeometry(R, 1);
    const bp = ico.getAttribute('position').array;
    const beaconGeo = new THREE.BufferGeometry();
    beaconGeo.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(bp), 3));
    const beacons = new THREE.Points(
      beaconGeo,
      new THREE.PointsMaterial({
        color: 0x3fd6ff,
        size: 9,
        map: assets().glow,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
      })
    );
    g.add(beacons);
    ico.dispose();
    this.boundary = g;
    this.scene.add(g);
  }

  _buildDust() {
    const n = this.quality === 'low' ? 220 : 420;
    const span = 260;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * span;
      pos[i * 3 + 1] = (Math.random() - 0.5) * span;
      pos[i * 3 + 2] = (Math.random() - 0.5) * span;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dust = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        color: 0x9fd8ff,
        size: 1.1,
        map: assets().glow,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    this.dust.frustumCulled = false;
    this.dustSpan = span;
    this.scene.add(this.dust);
  }

  update(dt, playerPos, speed01) {
    this.time += dt;
    this.sky.position.copy(playerPos);
    if (this.boundary) {
      this.boundary.rotation.y += dt * 0.008;
      this.boundary.rotation.x += dt * 0.004;
    }
    if (this.planet) this.planet.rotation.y += dt * 0.004;
    this.playerLight.position.copy(playerPos);
    if (this.nebulae) {
      const follow = this.mode === 'infinite' && this._nebulaBase;
      for (let i = 0; i < this.nebulae.length; i++) {
        const n = this.nebulae[i];
        if (follow) n.position.copy(playerPos).add(this._nebulaBase[i]);
        n.material.opacity = 0.3 + 0.1 * Math.sin(this.time * 0.25 + i * 2);
      }
    }
    // wrap dust around the player so there is always local parallax
    if (this.dust) {
      const span = this.dustSpan;
      const half = span / 2;
      const arr = this.dust.geometry.attributes.position.array;
      const px = playerPos.x, py = playerPos.y, pz = playerPos.z;
      const wrap = (v, p) => p + ((((v - p + half) % span) + span) % span) - half;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i] = wrap(arr[i], px);
        arr[i + 1] = wrap(arr[i + 1], py);
        arr[i + 2] = wrap(arr[i + 2], pz);
      }
      this.dust.geometry.attributes.position.needsUpdate = true;
    }
  }
}
