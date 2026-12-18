// Projectile pools with swept collision (no tunnelling at 60fps).
import * as THREE from '../../vendor/three.module.js';
import { CONFIG } from '../config.js';
import { segmentSphereHit } from '../core/mathx.js';
import { assets } from '../core/assets.js';

const tmp = new THREE.Vector3();

export class Projectiles {
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    this.playerPool = [];
    this.dronePool = [];
    this.enemyPool = [];
    this.activePlayer = [];
    this.activeEnemy = [];

    this.geoBolt = new THREE.BoxGeometry(0.26, 0.26, 9.5);
    this.geoOrb = new THREE.IcosahedronGeometry(0.62, 0);
    this.matPlayer = new THREE.MeshBasicMaterial({ color: 0x9ff8ff });
    this.matDrone = new THREE.MeshBasicMaterial({ color: 0x66ffcc });
    this.matEnemy = {
      magenta: new THREE.MeshBasicMaterial({ color: 0xff4d8f }),
      cyan: new THREE.MeshBasicMaterial({ color: 0x66d9ff }),
      gold: new THREE.MeshBasicMaterial({ color: 0xffcf66 }),
      violet: new THREE.MeshBasicMaterial({ color: 0xc07dff }),
    };
    this.maxPlayer = 240;
    this.maxEnemy = 220;
  }

  _makeBolt(kind, color) {
    const g = new THREE.Group();
    let mesh;
    if (kind === 'player') {
      mesh = new THREE.Mesh(this.geoBolt, this.matPlayer);
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: assets().glow,
          color: 0x66e0ff,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      glow.scale.set(7.5, 7.5, 1);
      const flare = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: assets().spark,
          color: 0xd8fbff,
          transparent: true,
          opacity: 0.75,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      flare.scale.set(11, 11, 1);
      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: assets().glow,
          color: 0x2fb9ff,
          transparent: true,
          opacity: 0.3,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      halo.scale.set(18, 18, 1);
      g.add(mesh, glow, flare, halo);
    } else if (kind === 'drone') {
      mesh = new THREE.Mesh(this.geoBolt, this.matDrone);
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: assets().glow,
          color: 0x55ffc8,
          transparent: true,
          opacity: 0.8,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      glow.scale.set(4.6, 4.6, 1);
      g.add(mesh, glow);
    } else {
      mesh = new THREE.Mesh(this.geoOrb, this.matEnemy[color] || this.matEnemy.magenta);
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: assets().glow,
          color: color === 'cyan' ? 0x66d9ff : color === 'gold' ? 0xffcf66 : color === 'violet' ? 0xc07dff : 0xff4d8f,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      glow.scale.set(4.8, 4.8, 1);
      g.add(mesh, glow);
    }
    g.visible = false;
    this.scene.add(g);
    return g;
  }

  _acquire(kind, color) {
    const pool = kind === 'player' ? this.playerPool : kind === 'drone' ? this.dronePool : this.enemyPool;
    const active = kind === 'enemy' ? this.activeEnemy.length : this.activePlayer.length;
    const cap = kind === 'enemy' ? this.maxEnemy : this.maxPlayer;
    let g = pool.pop();
    if (!g && active < cap) g = this._makeBolt(kind, color);
    return g || null;
  }

  _release(b, kind) {
    b.mesh.visible = false;
    b.active = false;
    if (kind === 'enemy') this.enemyPool.push(b.mesh);
    else if (kind === 'drone') this.dronePool.push(b.mesh);
    else this.playerPool.push(b.mesh);
  }

  firePlayer(origin, dir, damage, opts = {}) {
    const mesh = this._acquire('player');
    if (!mesh) return null;
    const b = {
      mesh,
      pos: mesh.position,
      vel: dir.clone().multiplyScalar(CONFIG.player.boltSpeed),
      damage,
      crit: !!opts.crit,
      pierce: opts.pierce || 0,
      life: CONFIG.player.boltLife,
      hits: new Set(),
      prev: origin.clone(),
      kind: 'player',
      active: true,
    };
    mesh.position.copy(origin);
    mesh.visible = true;
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    b.prev.copy(origin);
    this.activePlayer.push(b);
    return b;
  }

  fireDrone(origin, dir, damage) {
    const mesh = this._acquire('drone');
    if (!mesh) return null;
    const b = {
      mesh,
      pos: mesh.position,
      vel: dir.clone().multiplyScalar(CONFIG.player.boltSpeed * 0.82),
      damage,
      crit: false,
      pierce: 0,
      life: 1.4,
      hits: new Set(),
      prev: origin.clone(),
      kind: 'drone',
      active: true,
    };
    mesh.position.copy(origin);
    mesh.visible = true;
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    this.activePlayer.push(b);
    return b;
  }

  fireEnemy(origin, dir, damage, opts = {}) {
    const mesh = this._acquire('enemy', opts.color || 'magenta');
    if (!mesh) return null;
    const speed = opts.speed || CONFIG.bullet.enemySpeed;
    const b = {
      mesh,
      pos: mesh.position,
      vel: dir.clone().multiplyScalar(speed),
      damage,
      life: CONFIG.bullet.enemyLife,
      prev: origin.clone(),
      kind: 'enemy',
      active: true,
      radius: opts.radius || 0.75,
    };
    mesh.position.copy(origin);
    mesh.visible = true;
    const s = opts.scale || 1;
    mesh.scale.setScalar(s);
    this.activeEnemy.push(b);
    return b;
  }

  slashAt(pos, radius) {
    for (const b of this.activeEnemy) {
      if (!b.active) continue;
      if (b.pos.distanceToSquared(pos) < radius * radius) {
        b.active = false;
        b.mesh.visible = false;
        this.game.effects.burst(b.pos, 0x9ef6ff, 5, 16, 1.2, 0.3);
      }
    }
  }

  clear() {
    for (const b of this.activePlayer) this._release(b, b.kind === 'drone' ? 'drone' : 'player');
    for (const b of this.activeEnemy) this._release(b, 'enemy');
    this.activePlayer.length = 0;
    this.activeEnemy.length = 0;
  }

  update(dt) {
    const game = this.game;
    const enemies = game.enemies;

    // ---- player & drone bolts -----------------------------------
    for (let i = this.activePlayer.length - 1; i >= 0; i--) {
      const b = this.activePlayer[i];
      if (!b.active) {
        this.activePlayer.splice(i, 1);
        continue;
      }
      b.prev.copy(b.pos);
      b.pos.addScaledVector(b.vel, dt);
      b.life -= dt;
      if (b.life <= 0) {
        b.active = false;
        this._release(b, b.kind === 'drone' ? 'drone' : 'player');
        this.activePlayer.splice(i, 1);
        continue;
      }
      // Swept hit test against every live enemy. A landmark closer than the
      // enemy blocks the shot first.
      const landmark = game.infinite?.active ? game.infinite.segmentHit(b.prev, b.pos, 0.6) : null;
      const landmarkT = landmark ? landmark.t : Infinity;
      let consumed = false;
      for (const e of enemies.list) {
        if (!e.alive) continue;
        if (b.hits.has(e.id)) continue;
        const r = e.radius + 0.5;
        const t = segmentSphereHit(
          b.prev.x, b.prev.y, b.prev.z,
          b.pos.x, b.pos.y, b.pos.z,
          e.pos.x, e.pos.y, e.pos.z,
          r
        );
        if (t === null || t > landmarkT) continue;
        b.hits.add(e.id);
        const impact = tmp.copy(b.prev).lerp(b.pos, t);
        game.damageEnemy(e, b.damage, { crit: b.crit, source: b.kind, point: impact });
        game.effects.burst(impact, b.crit ? 0xffd166 : 0x8feaff, b.crit ? 7 : 4, 15, 1.2, 0.28);
        if (b.pierce > 0) {
          b.pierce--;
          b.damage *= 0.86;
        } else {
          b.active = false;
          this._release(b, b.kind === 'drone' ? 'drone' : 'player');
          this.activePlayer.splice(i, 1);
          consumed = true;
          break;
        }
      }
      if (consumed) continue;
      if (landmark) {
        const impact = tmp.copy(b.prev).lerp(b.pos, landmark.t);
        game.effects.burst(impact, 0x9ccfff, 5, 14, 1.2, 0.26);
        b.active = false;
        this._release(b, b.kind === 'drone' ? 'drone' : 'player');
        this.activePlayer.splice(i, 1);
      }
    }

    // ---- enemy bolts --------------------------------------------
    const player = game.player;
    for (let i = this.activeEnemy.length - 1; i >= 0; i--) {
      const b = this.activeEnemy[i];
      if (!b.active) {
        this._release(b, 'enemy');
        this.activeEnemy.splice(i, 1);
        continue;
      }
      b.prev.copy(b.pos);
      b.pos.addScaledVector(b.vel, dt);
      b.life -= dt;
      const landmark = game.infinite?.active ? game.infinite.segmentHit(b.prev, b.pos, 0.3) : null;
      const landmarkT = landmark ? landmark.t : Infinity;
      let dead = b.life <= 0;
      if (!dead && player.alive) {
        const t = segmentSphereHit(
          b.prev.x, b.prev.y, b.prev.z,
          b.pos.x, b.pos.y, b.pos.z,
          player.pos.x, player.pos.y, player.pos.z,
          CONFIG.player.radius
        );
        if (t !== null && t <= landmarkT) {
          const impact = tmp.copy(b.prev).lerp(b.pos, t);
          if (player.takeDamage(b.damage, b.prev)) {
            game.effects.burst(impact, 0xff4d8f, 10, 22, 1.6, 0.4);
          }
          dead = true;
        }
      }
      if (!dead && landmark) {
        const impact = tmp.copy(b.prev).lerp(b.pos, landmark.t);
        game.effects.burst(impact, 0x9ccfff, 4, 12, 1.0, 0.22);
        dead = true;
      }
      if (dead) {
        this._release(b, 'enemy');
        this.activeEnemy.splice(i, 1);
      }
    }
  }
}
