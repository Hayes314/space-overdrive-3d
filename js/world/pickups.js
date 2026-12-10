// XP crystals and repair pickups.
import * as THREE from '../../vendor/three.module.js';
import { glowSprite, assets } from '../core/assets.js';
import { clamp } from '../core/mathx.js';

const GEO = new THREE.OctahedronGeometry(1.15, 0);
const MAT = new THREE.MeshBasicMaterial({ color: 0x9ef6ff });
const REPAIR_MAT = new THREE.MeshBasicMaterial({ color: 0x6dffb0 });
const REPAIR_GEO = new THREE.BoxGeometry(0.55, 0.55, 0.55);

export class Pickups {
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    this.list = [];
    this.max = 220;
  }

  dropXp(pos, total, color = 0x9ef6ff) {
    const count = clamp(Math.ceil(total / 2), 1, 9);
    const value = total / count;
    for (let i = 0; i < count; i++) {
      if (this.list.length >= this.max) break;
      const offset = new THREE.Vector3(
        Math.random() * 2 - 1,
        Math.random() * 2 - 1,
        Math.random() * 2 - 1
      ).normalize().multiplyScalar(2 + Math.random() * 5);
      this._spawn('xp', pos.clone().add(offset), value, color);
    }
  }

  dropRepair(pos) {
    if (this.list.length >= this.max) return;
    this._spawn('repair', pos.clone(), 0, 0x6dffb0);
  }

  _spawn(kind, pos, value, color) {
    const group = new THREE.Group();
    const core = new THREE.Mesh(kind === 'xp' ? GEO : REPAIR_GEO, kind === 'xp' ? MAT : REPAIR_MAT);
    if (kind === 'xp') core.scale.setScalar(0.85);
    group.add(core);
    const glow = glowSprite(kind === 'xp' ? color : 0x6dffb0, kind === 'xp' ? 5.5 : 7, 0.75);
    group.add(glow);
    if (kind === 'xp') {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.9, 0.05, 3, 18),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6 })
      );
      ring.rotation.x = Math.PI / 2;
      group.add(ring);
      group.userData.ring = ring;
    }
    group.position.copy(pos);
    this.scene.add(group);
    this.list.push({
      kind,
      value,
      group,
      core,
      pos: group.position,
      vel: new THREE.Vector3(
        (Math.random() - 0.5) * 6,
        (Math.random() - 0.5) * 6,
        (Math.random() - 0.5) * 6
      ),
      phase: Math.random() * Math.PI * 2,
      life: 0,
      magnetized: false,
    });
  }

  update(dt, player) {
    const stats = player.stats;
    const magnetBase = 30 * stats.magnet;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.life += dt;
      const dist = p.pos.distanceTo(player.pos);
      let speed = 0;
      if (dist < 7.5) {
        this._collect(p, player);
        this.scene.remove(p.group);
        this.list.splice(i, 1);
        continue;
      }
      if (dist < magnetBase) {
        p.magnetized = true;
        speed = 95 + (1 - dist / magnetBase) * 120;
      }
      if (p.magnetized) {
        const dir = player.pos.clone().sub(p.pos).normalize();
        p.pos.addScaledVector(dir, speed * dt);
        // slight arc toward camera
      } else {
        p.vel.multiplyScalar(Math.exp(-2.2 * dt));
        p.pos.addScaledVector(p.vel, dt);
      }
      p.core.rotation.y += dt * 2.4;
      p.core.rotation.x += dt * 1.1;
      p.group.position.y += Math.sin(this.game.time * 3 + p.phase) * 0.004;
      if (p.group.userData.ring) {
        p.group.userData.ring.rotation.z += dt * 1.6;
        p.group.userData.ring.scale.setScalar(1 + Math.sin(this.game.time * 4 + p.phase) * 0.12);
      }
    }
  }

  _collect(p, player) {
    if (p.kind === 'xp') {
      this.game.addXp(p.value);
      this.game.audio.pickup();
      this.game.effects.burst(p.pos, 0x9ef6ff, 4, 10, 1, 0.3);
    } else {
      player.heal(24);
      this.game.audio.repair();
      this.game.hud?.toast('+24 船體', 1.2);
      this.game.effects.burst(p.pos, 0x6dffb0, 10, 16, 1.4, 0.45);
    }
  }

  clear() {
    for (const p of this.list) this.scene.remove(p.group);
    this.list.length = 0;
  }
}

void assets;
