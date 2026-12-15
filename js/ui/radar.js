// Holographic 3D radar: real geometry rendered into a scissored viewport.
import * as THREE from '../../vendor/three.module.js';
import { CONFIG } from '../config.js';
import { clamp, radarLocalBasis } from '../core/mathx.js';

const BLIP_VERT = /* glsl */ `
  uniform float uScale;
  attribute float psize;
  attribute vec3 pcolor;
  attribute float palpha;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vColor = pcolor;
    vAlpha = palpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = psize * uScale;
  }
`;

const BLIP_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 d = gl_PointCoord - vec2(0.5);
    float r = length(d) * 2.0;
    float a = smoothstep(1.0, 0.15, r);
    gl_FragColor = vec4(vColor, a * vAlpha);
  }
`;

const MAX_BLIPS = 260;

export class Radar {
  constructor(game) {
    this.game = game;
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1.5, 1.5, 1.5, -1.5, 0.1, 20);
    this.camera.position.set(0, 2.35, 2.7);
    this.camera.lookAt(0, 0, 0);
    this.time = 0;
    this.range = CONFIG.radar.range;

    this._buildBackdrop();
    this._buildGrid();
    this._buildBlips();

    this.tmp = new THREE.Vector3();
    this.rect = { left: 0, top: 0, width: 240, height: 240 };
  }

  _buildBackdrop() {
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(1.62, 64),
      new THREE.MeshBasicMaterial({
        color: 0x02070f,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        depthTest: false,
      })
    );
    disc.renderOrder = -5;
    // face the camera
    disc.rotation.x = -0.72;
    disc.position.y = -0.15;
    this.scene.add(disc);

    const rim = new THREE.Mesh(
      new THREE.RingGeometry(1.5, 1.56, 84),
      new THREE.MeshBasicMaterial({
        color: 0x2fe0ff,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
      })
    );
    rim.rotation.x = -0.72;
    rim.position.y = -0.15;
    this.scene.add(rim);
  }

  _buildGrid() {
    const floor = -CONFIG.radar.floor;
    const grid = new THREE.Group();

    const ringMat = new THREE.LineBasicMaterial({
      color: 0x2fe0ff,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (let i = 1; i <= 3; i++) {
      const pts = [];
      const r = (i / 3) * 1.0;
      for (let a = 0; a <= 64; a++) {
        const th = (a / 64) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(th) * r, floor, Math.sin(th) * r));
      }
      grid.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), ringMat));
    }

    const spokeMat = new THREE.LineBasicMaterial({
      color: 0x2fe0ff,
      transparent: true,
      opacity: 0.12,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (let i = 0; i < 8; i++) {
      const th = (i / 8) * Math.PI * 2;
      const pts = [
        new THREE.Vector3(0, floor, 0),
        new THREE.Vector3(Math.cos(th), floor, Math.sin(th)),
      ];
      grid.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), spokeMat));
    }

    // forward cone
    const wedgeShape = new THREE.Shape();
    wedgeShape.moveTo(0, 0);
    wedgeShape.absarc(0, 0, 1.02, -Math.PI / 2 - 0.42, -Math.PI / 2 + 0.42, false);
    wedgeShape.lineTo(0, 0);
    const wedge = new THREE.Mesh(
      new THREE.ShapeGeometry(wedgeShape, 24),
      new THREE.MeshBasicMaterial({
        color: 0x2fe0ff,
        transparent: true,
        opacity: 0.07,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    wedge.rotation.x = -Math.PI / 2;
    wedge.position.y = floor + 0.002;
    grid.add(wedge);

    // vertical altitude axis
    const axisMat = new THREE.LineBasicMaterial({ color: 0x2fe0ff, transparent: true, opacity: 0.2 });
    grid.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, floor, 0),
          new THREE.Vector3(0, 0.72, 0),
        ]),
        axisMat
      )
    );

    // wire sphere
    const sphere = new THREE.LineSegments(
      new THREE.WireframeGeometry(new THREE.SphereGeometry(1, 12, 6)),
      new THREE.LineBasicMaterial({
        color: 0x2fe0ff,
        transparent: true,
        opacity: 0.055,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    grid.add(sphere);
    this.sphere = sphere;

    // player marker
    const tri = new THREE.BufferGeometry();
    const markerY = 0.0;
    tri.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [0, markerY, -0.12, -0.09, markerY, 0.08, 0.09, markerY, 0.08],
        3
      )
    );
    tri.setIndex([0, 1, 2]);
    const marker = new THREE.Mesh(
      tri,
      new THREE.MeshBasicMaterial({
        color: 0x9ef6ff,
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    grid.add(marker);

    // rotating sweep
    const sweepGroup = new THREE.Group();
    const sweepMat = new THREE.LineBasicMaterial({
      color: 0x62f0ff,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
    });
    sweepGroup.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(0, 0, -1),
        ]),
        sweepMat
      )
    );
    const sector = new THREE.Mesh(
      new THREE.CircleGeometry(1, 20, Math.PI / 2 - 0.42, 0.42),
      new THREE.MeshBasicMaterial({
        color: 0x2fe0ff,
        transparent: true,
        opacity: 0.09,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    sector.rotation.x = -Math.PI / 2;
    sweepGroup.add(sector);
    sweepGroup.position.y = floor + 0.004;
    this.sweep = sweepGroup;
    grid.add(sweepGroup);

    this.grid = grid;
    this.scene.add(grid);
  }

  _buildBlips() {
    const pos = new Float32Array(MAX_BLIPS * 3);
    const color = new Float32Array(MAX_BLIPS * 3);
    const size = new Float32Array(MAX_BLIPS);
    const alpha = new Float32Array(MAX_BLIPS);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('pcolor', new THREE.BufferAttribute(color, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('psize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('palpha', new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0, 0);
    this.blipUniforms = { uScale: { value: 1 } };
    this.blipGeo = geo;
    this.blips = new THREE.Points(
      geo,
      new THREE.ShaderMaterial({
        uniforms: this.blipUniforms,
        vertexShader: BLIP_VERT,
        fragmentShader: BLIP_FRAG,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
      })
    );
    this.blips.frustumCulled = false;
    this.blips.renderOrder = 2;
    this.scene.add(this.blips);

    const stemPos = new Float32Array(MAX_BLIPS * 6);
    const stemCol = new Float32Array(MAX_BLIPS * 6);
    const sgeo = new THREE.BufferGeometry();
    sgeo.setAttribute('position', new THREE.BufferAttribute(stemPos, 3).setUsage(THREE.DynamicDrawUsage));
    sgeo.setAttribute('color', new THREE.BufferAttribute(stemCol, 3).setUsage(THREE.DynamicDrawUsage));
    sgeo.setDrawRange(0, 0);
    this.stemGeo = sgeo;
    this.stems = new THREE.LineSegments(
      sgeo,
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.5,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
      })
    );
    this.stems.frustumCulled = false;
    this.stems.renderOrder = 1;
    this.scene.add(this.stems);
  }

  setRect(rect) {
    this.rect = rect;
    const scale = rect.height / 250;
    this.blipUniforms.uScale.value = Math.max(0.55, scale);
  }

  update(dt, game) {
    this.time += dt;
    this.sweep.rotation.y -= dt * 1.15;
    this.sphere.rotation.y += dt * 0.08;

    const player = game.player;
    const R = this.range;
    const alt = CONFIG.radar.altitudeScale;
    const floor = -CONFIG.radar.floor;
    const pos = this.blipGeo.attributes.position.array;
    const col = this.blipGeo.attributes.pcolor.array;
    const size = this.blipGeo.attributes.psize.array;
    const alpha = this.blipGeo.attributes.palpha.array;
    const stemPos = this.stemGeo.attributes.position.array;
    const stemCol = this.stemGeo.attributes.color.array;
    let n = 0;
    let stems = 0;

    const push = (worldPos, color, px, a) => {
      if (n >= MAX_BLIPS) return;
      const l = radarLocalBasis(
        player.pos.x, player.pos.y, player.pos.z,
        player.right, player.up, player.forward,
        worldPos.x, worldPos.y, worldPos.z
      );
      let nx = l.x / R;
      let nz = l.z / R;
      const rad = Math.hypot(nx, nz);
      if (rad > 1) {
        nx /= rad;
        nz /= rad;
      }
      const sx = nx;
      const sz = -nz;
      const sy = clamp((l.y / R) * alt, -0.6, 0.6);
      const i3 = n * 3;
      pos[i3] = sx;
      pos[i3 + 1] = sy;
      pos[i3 + 2] = sz;
      col[i3] = color.r;
      col[i3 + 1] = color.g;
      col[i3 + 2] = color.b;
      size[n] = px;
      alpha[n] = a;
      if (Math.abs(sy - floor) > 0.02 && stems < MAX_BLIPS) {
        const s6 = stems * 6;
        stemPos[s6] = sx;
        stemPos[s6 + 1] = floor;
        stemPos[s6 + 2] = sz;
        stemPos[s6 + 3] = sx;
        stemPos[s6 + 4] = sy;
        stemPos[s6 + 5] = sz;
        const dim = 0.5;
        stemCol[s6] = color.r * dim;
        stemCol[s6 + 1] = color.g * dim;
        stemCol[s6 + 2] = color.b * dim;
        stemCol[s6 + 3] = color.r * 0.9;
        stemCol[s6 + 4] = color.g * 0.9;
        stemCol[s6 + 5] = color.b * 0.9;
        stems++;
      }
      n++;
    };

    const c = new THREE.Color();
    for (const e of game.enemies.list) {
      if (!e.alive) continue;
      c.setHex(e.def.color);
      if (e.elite) c.lerp(new THREE.Color(0xffd166), 0.55);
      const p = e.type === 'dreadnought' ? 14 : e.elite ? 10 : e.type === 'tank' ? 9 : e.type === 'splitter' ? 8 : 7;
      push(e.pos, c, p, e.type === 'dreadnought' ? 1 : 0.92);
    }
    for (const p of game.pickups.list) {
      c.setHex(p.kind === 'repair' ? 0x6dffb0 : 0x66ff9e);
      push(p.pos, c, 4.2, 0.75);
    }

    this.blipGeo.setDrawRange(0, n);
    this.blipGeo.attributes.position.needsUpdate = true;
    this.blipGeo.attributes.pcolor.needsUpdate = true;
    this.blipGeo.attributes.psize.needsUpdate = true;
    this.blipGeo.attributes.palpha.needsUpdate = true;
    this.stemGeo.setDrawRange(0, stems * 2);
    this.stemGeo.attributes.position.needsUpdate = true;
    this.stemGeo.attributes.color.needsUpdate = true;
  }

  /** Render into the DOM panel rect. Call after the main render. */
  render(renderer) {
    const rect = this.rect;
    if (!rect || rect.width < 10 || rect.height < 10) return;
    const h = renderer.domElement.clientHeight;
    const x = rect.left;
    const y = h - rect.bottom;
    renderer.setScissorTest(true);
    renderer.setViewport(x, y, rect.width, rect.height);
    renderer.setScissor(x, y, rect.width, rect.height);
    renderer.clearDepth();
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.render(this.scene, this.camera);
    renderer.autoClear = autoClear;
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, renderer.domElement.clientWidth, renderer.domElement.clientHeight);
  }
}
