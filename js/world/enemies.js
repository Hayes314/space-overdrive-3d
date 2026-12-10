// Enemy archetypes, 3D steering, boss encounters.
import * as THREE from '../../vendor/three.module.js';
import { ENEMY_TYPES, SPAWN_TABLE, CONFIG } from '../config.js';
import { enemyHpScale, enemyDamageScale } from '../systems/waves.js';
import { glowSprite } from '../core/assets.js';
import { clamp, randRange } from '../core/mathx.js';

const tmp1 = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const tmp3 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

// ------------------------------------------------------------------ shared art
function coneZ(radius, height, seg) {
  const g = new THREE.ConeGeometry(radius, height, seg);
  g.rotateX(Math.PI / 2);
  return g;
}

const GEO = {
  chaserBody: coneZ(2.3, 7.2, 4),
  chaserWing: new THREE.BoxGeometry(0.3, 2.4, 3.0),
  speederBody: coneZ(1.35, 5.6, 6),
  speederWing: new THREE.BoxGeometry(4.8, 0.16, 1.5),
  splitterBody: new THREE.IcosahedronGeometry(4.3, 0),
  splitterCore: new THREE.IcosahedronGeometry(2.1, 0),
  shardBody: new THREE.OctahedronGeometry(2.1, 0),
  sniperBody: new THREE.OctahedronGeometry(2.4, 0),
  sniperBarrel: new THREE.CylinderGeometry(0.24, 0.3, 7, 6).rotateX(Math.PI / 2),
  tankHull: new THREE.BoxGeometry(9, 5.4, 12),
  tankPod: new THREE.BoxGeometry(2.6, 6.4, 8),
  bossHull: new THREE.BoxGeometry(36, 15, 52),
  bossSpine: new THREE.BoxGeometry(7, 28, 24),
  bossWing: new THREE.BoxGeometry(50, 2.2, 17),
  bossCore: new THREE.IcosahedronGeometry(8, 1),
  bossTurret: new THREE.CylinderGeometry(2, 2.4, 7, 6).rotateX(Math.PI / 2),
  bossRing: new THREE.TorusGeometry(34, 0.9, 6, 64),
};

const MAT = {};
const ELITE_AURA_GEO = new THREE.IcosahedronGeometry(1, 1);
function bodyMaterial(type, color) {
  if (!MAT[type]) {
    MAT[type] = new THREE.MeshStandardMaterial({
      color: 0x0e1626,
      metalness: 0.82,
      roughness: 0.32,
      emissive: new THREE.Color(color).multiplyScalar(0.55),
      emissiveIntensity: 1.1,
    });
  }
  return MAT[type];
}
const EDGE_MAT = {};
function edgeMaterial(color) {
  if (!EDGE_MAT[color]) {
    EDGE_MAT[color] = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
    });
  }
  return EDGE_MAT[color];
}

const EDGE_GEO = new WeakMap();
function edgeGeometry(geo) {
  let e = EDGE_GEO.get(geo);
  if (!e) {
    e = new THREE.EdgesGeometry(geo, 24);
    EDGE_GEO.set(geo, e);
  }
  return e;
}

function addEdges(group, geo, color) {
  const e = new THREE.LineSegments(edgeGeometry(geo), edgeMaterial(color));
  group.add(e);
  return e;
}

function buildMesh(type, def, elite) {
  const g = new THREE.Group();
  const mat = bodyMaterial(type, def.color);
  const color = def.color;
  if (type === 'chaser') {
    const body = new THREE.Mesh(GEO.chaserBody, mat);
    g.add(body);
    addEdges(g, GEO.chaserBody, color);
    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(GEO.chaserWing, mat);
      w.position.set(s * 2.1, 0, 0.4);
      w.rotation.z = s * 0.5;
      g.add(w);
    }
    const core = glowSprite(color, 6.5, 0.8);
    core.position.z = -0.6;
    g.add(core);
  } else if (type === 'speeder') {
    g.add(new THREE.Mesh(GEO.speederBody, mat));
    addEdges(g, GEO.speederBody, color);
    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(GEO.speederWing, mat);
      w.position.set(s * 2.2, 0, -0.5);
      w.rotation.y = s * 0.42;
      g.add(w);
    }
    const core = glowSprite(color, 5, 0.85);
    core.position.z = -1.6;
    g.add(core);
  } else if (type === 'splitter') {
    g.add(new THREE.Mesh(GEO.splitterBody, mat));
    addEdges(g, GEO.splitterBody, color);
    const core = new THREE.Mesh(GEO.splitterCore, new THREE.MeshBasicMaterial({ color }));
    g.add(core);
    const glow = glowSprite(color, 14, 0.55);
    g.add(glow);
  } else if (type === 'shard') {
    g.add(new THREE.Mesh(GEO.shardBody, mat));
    addEdges(g, GEO.shardBody, color);
    const glow = glowSprite(color, 7, 0.7);
    g.add(glow);
  } else if (type === 'sniper') {
    const body = new THREE.Mesh(GEO.sniperBody, mat);
    body.scale.set(0.9, 0.9, 1.7);
    g.add(body);
    addEdges(g, GEO.sniperBody, color);
    const barrel = new THREE.Mesh(GEO.sniperBarrel, mat);
    barrel.position.z = 3.6;
    g.add(barrel);
    const tip = glowSprite(color, 3.4, 0.9);
    tip.position.z = 6.4;
    g.add(tip);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(2.6, 0.1, 4, 20),
      new THREE.MeshBasicMaterial({ color })
    );
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
  } else if (type === 'tank') {
    g.add(new THREE.Mesh(GEO.tankHull, mat));
    addEdges(g, GEO.tankHull, color);
    for (const s of [-1, 1]) {
      const pod = new THREE.Mesh(GEO.tankPod, mat);
      pod.position.set(s * 5.4, -0.2, -0.5);
      g.add(pod);
    }
    const ram = new THREE.Mesh(coneZ(2.6, 6, 4), mat);
    ram.position.z = 8;
    g.add(ram);
    const slitMat = new THREE.MeshBasicMaterial({ color });
    const slit = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.5, 0.5), slitMat);
    slit.position.set(0, 1.2, 6.1);
    g.add(slit);
    const glow = glowSprite(color, 16, 0.35);
    g.add(glow);
  } else if (type === 'dreadnought') {
    const hull = new THREE.Mesh(GEO.bossHull, mat);
    g.add(hull);
    addEdges(g, GEO.bossHull, color);
    const spine = new THREE.Mesh(GEO.bossSpine, mat);
    spine.position.set(0, 15, -4);
    g.add(spine);
    addEdges(g, GEO.bossSpine, color).position.set(0, 15, -4);
    for (const s of [-1, 1]) {
      const wing = new THREE.Mesh(GEO.bossWing, mat);
      wing.position.set(s * 31, -1, -2);
      wing.rotation.z = s * -0.1;
      g.add(wing);
      addEdges(g, GEO.bossWing, color).position.copy(wing.position);
      const pod = new THREE.Mesh(new THREE.BoxGeometry(6, 8, 22), mat);
      pod.position.set(s * 20, 9, -2);
      g.add(pod);
      const turret = new THREE.Mesh(GEO.bossTurret, mat);
      turret.position.set(s * 13, 9.5, 16);
      g.add(turret);
      const turret2 = new THREE.Mesh(GEO.bossTurret, mat);
      turret2.position.set(s * 13, -8, 12);
      g.add(turret2);
    }
    const core = new THREE.Mesh(GEO.bossCore, new THREE.MeshBasicMaterial({ color: 0xffe6a0 }));
    core.position.z = -14;
    g.add(core);
    const coreGlow = glowSprite(0xffcf66, 100, 0.85);
    coreGlow.position.z = -14;
    g.add(coreGlow);
    const ring = new THREE.Mesh(
      GEO.bossRing,
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending })
    );
    ring.position.z = -10;
    g.add(ring);
    const outer = new THREE.Mesh(
      new THREE.TorusGeometry(46, 0.5, 4, 64),
      new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending })
    );
    outer.position.z = -10;
    g.add(outer);
    g.userData.ring = ring;
    g.userData.outerRing = outer;
    g.userData.coreGlow = coreGlow;
  }

  if (elite) {
    const aura = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        color: 0xffd166,
        wireframe: true,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
      })
    );
    aura.scale.setScalar(def.radius * 1.35);
    g.add(aura);
    g.userData.aura = aura;
  }

  const aura = {
    chaser: 10, speeder: 8, splitter: 20, shard: 9, sniper: 10, tank: 22,
  }[type];
  if (aura) {
    g.add(glowSprite(color, aura, 0.32));
  }

  const hitGlow = glowSprite(0xffffff, def.radius * 4.2, 0);
  g.add(hitGlow);
  g.userData.hitGlow = hitGlow;
  return g;
}

// ------------------------------------------------------------------ Enemy
let nextId = 1;

export class Enemy {
  constructor(manager, type, pos, opts = {}) {
    this.id = nextId++;
    this.type = type;
    this.def = ENEMY_TYPES[type];
    this.manager = manager;
    this.game = manager.game;
    this.elite = !!opts.elite && !['dreadnought', 'shard'].includes(type);
    this.wave = opts.wave || 1;
    const diff = manager.game.diff;
    this.radius = this.def.radius * (this.elite ? 1.18 : 1);
    this.maxHp =
      (type === 'dreadnought'
        ? 950 * (1 + this.wave * 0.2)
        : this.def.hp * enemyHpScale(this.wave, diff)) *
      (this.elite ? 5.5 : 1);
    this.hp = this.maxHp;
    this.speed = this.def.speed * (this.elite ? 1.22 : 1) * (0.94 + Math.random() * 0.12);
    this.vel = new THREE.Vector3();
    this.alive = true;
    this.mesh = buildMesh(type, this.def, this.elite);
    this.mesh.position.copy(pos);
    this.mesh.scale.setScalar(this.elite ? 1.15 : 1);
    this.pos = this.mesh.position;
    this.phase = Math.random() * Math.PI * 2;
    this.shootTimer = randRange(1.2, 2.6);
    this.contactCd = 0;
    this.bladeCd = 0;
    this.flash = 0;
    this.trailTimer = Math.random() * 0.2;
    this.spin = type === 'splitter' ? randRange(-0.4, 0.4) : 0;
    this.spawnAnim = 0;
    this.addTimer = 7;
    manager.scene.add(this.mesh);
    if (this.elite) this._applyEliteTint();
  }

  _applyEliteTint() {
    this.mesh.traverse((o) => {
      if (o.isSprite) o.material.color.lerp(new THREE.Color(0xffd166), 0.55);
    });
  }

  get damageMul() {
    return enemyDamageScale(this.wave, this.manager.game.diff) * (this.elite ? 1.9 : 1);
  }

  update(dt, player) {
    if (!this.alive) return;
    this.spawnAnim = Math.min(1, this.spawnAnim + dt * 2.4);
    this.shootTimer -= dt;
    this.contactCd = Math.max(0, this.contactCd - dt);
    this.bladeCd = Math.max(0, this.bladeCd - dt);

    const toPlayer = tmp1.copy(player.pos).sub(this.pos);
    const dist = Math.max(0.001, toPlayer.length());
    const dir = toPlayer.multiplyScalar(1 / dist);
    const desired = tmp2.set(0, 0, 0);
    const behavior = this.type === 'dreadnought' ? 'boss' : this.def.behavior;

    if (behavior === 'chase') {
      desired.copy(dir).multiplyScalar(this.speed);
      if (this.type === 'chaser') {
        const side = tmp3.crossVectors(dir, UP).normalize();
        desired.addScaledVector(side, Math.sin(this.game.time * 0.9 + this.phase) * this.speed * 0.42);
      }
      if (this.type === 'splitter' || this.type === 'tank') desired.y *= 0.55;
    } else if (behavior === 'weave') {
      const side = tmp3.crossVectors(dir, UP).normalize();
      const wobble = Math.sin(this.game.time * 3.2 + this.phase) * 0.85;
      desired.copy(dir).addScaledVector(side, wobble).normalize().multiplyScalar(this.speed);
    } else if (behavior === 'sniper') {
      const radial = clamp((dist - 230) / 90, -1, 1);
      const side = tmp3.crossVectors(dir, UP).normalize();
      const strafe = Math.sin(this.game.time * 0.8 + this.phase) * 0.8;
      desired
        .copy(dir)
        .multiplyScalar(radial * this.speed)
        .addScaledVector(side, strafe * this.speed * 0.7);
      if (dist < 480 && this.shootTimer <= 0) this._shootSniper(player);
    } else if (behavior === 'boss') {
      const want = 300;
      const radial = dist > want + 60 ? 1 : dist < want - 60 ? -0.8 : 0;
      const side = tmp3.crossVectors(dir, UP).normalize();
      desired
        .copy(dir)
        .multiplyScalar(radial * this.speed)
        .addScaledVector(side, this.speed * 0.55);
      if (this.shootTimer <= 0) this._bossFire(player);
      this.addTimer -= dt;
      if (this.addTimer <= 0) {
        this.addTimer = 9;
        this.manager.spawnAdds(this, 2);
      }
    }

    // engine exhaust trail
    this.trailTimer -= dt;
    if (this.trailTimer <= 0) {
      this.trailTimer = this.type === 'dreadnought' ? 0.05 : 0.17;
      const back = this.pos.clone().addScaledVector(dir, -this.radius * 1.05);
      this.game.effects.burst(back, this.def.color, this.type === 'dreadnought' ? 3 : 1, 3.5, this.type === 'dreadnought' ? 9 : 1.8, 0.5, 1.2);
    }

    // steer
    const k = 1 - Math.exp(-2.8 * dt);
    this.vel.lerp(desired, k);
    this.pos.addScaledVector(this.vel, dt);
    this.mesh.lookAt(player.pos);
    if (this.type === 'splitter') this.mesh.rotateZ(this.game.time * this.spin);
    if (this.type === 'dreadnought') {
      if (this.mesh.userData.ring) this.mesh.userData.ring.rotation.z += dt * 0.5;
      if (this.mesh.userData.outerRing) this.mesh.userData.outerRing.rotation.z -= dt * 0.28;
      if (this.mesh.userData.coreGlow) {
        const p = 0.7 + 0.3 * Math.sin(this.game.time * 4);
        this.mesh.userData.coreGlow.material.opacity = 0.6 * p;
      }
    }
    if (this.elite && this.mesh.userData.aura) {
      this.mesh.userData.aura.rotation.x += dt * 0.8;
      this.mesh.userData.aura.rotation.y += dt * 1.1;
      this.mesh.userData.aura.material.opacity = 0.25 + 0.2 * Math.sin(this.game.time * 5 + this.phase);
    }

    // contact damage
    const hitR = this.radius + CONFIG.player.radius;
    if (dist < hitR + 1.2) {
      const kamikaze = ['chaser', 'speeder', 'shard'].includes(this.type);
      if (kamikaze) {
        if (player.alive) player.takeDamage(this.def.ramDamage * this.damageMul, this.pos);
        this.die('ram');
        return;
      }
      if (this.contactCd <= 0 && player.alive) {
        this.contactCd = 1.15;
        player.takeDamage(this.def.ramDamage * this.damageMul, this.pos);
        this.vel.addScaledVector(dir, -26);
      }
    }

    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 6);
      const hg = this.mesh.userData.hitGlow;
      if (hg) hg.material.opacity = this.flash * 0.9;
    }
    if (this.mesh.userData.aura) {
      this.mesh.userData.aura.visible = this.elite;
    }
  }

  _shootSniper(player) {
    this.shootTimer = this.def.shootInterval * (0.85 + Math.random() * 0.35);
    const speed = this.def.shotSpeed;
    const lead = tmp3.copy(player.pos).addScaledVector(player.vel, 0.35).sub(this.pos).normalize();
    const origin = this.pos.clone().addScaledVector(lead, this.radius + 2.5);
    this.game.projectiles.fireEnemy(origin, lead, this.def.shotDamage * this.damageMul, {
      color: 'cyan',
      speed,
      scale: 1.1,
    });
    this.game.audio.enemyShot(this.game.audio.trackPan(this.pos, this.game.camera));
  }

  _bossFire(player) {
    const enraged = this.hp < this.maxHp * 0.5;
    this.shootTimer = (enraged ? 1.05 : 1.5) * (0.9 + Math.random() * 0.2);
    const forward = tmp3.copy(player.pos).sub(this.pos).normalize();
    const right = new THREE.Vector3().crossVectors(forward, UP).normalize();
    const origin = this.pos.clone().addScaledVector(forward, 24);
    const count = enraged ? 9 : 7;
    for (let i = 0; i < count; i++) {
      const off = (i - (count - 1) / 2) * 0.13;
      const dir = forward.clone().applyAxisAngle(UP, off);
      const o = origin.clone().addScaledVector(right, off * 26);
      this.game.projectiles.fireEnemy(o, dir, this.def.shotDamage * this.damageMul, {
        color: this.elite ? 'violet' : 'gold',
        speed: 230,
        scale: 1.7,
      });
    }
    this.game.audio.enemyShot(0.4);
    this.game.audio.enemyShot(-0.4);
  }

  hurt(amount) {
    if (!this.alive) return;
    this.hp -= amount;
    this.flash = 1;
    if (this.hp <= 0) this.die('damage');
  }

  die(cause) {
    if (!this.alive) return;
    this.alive = false;
    const g = this.game;
    const scale = this.type === 'dreadnought' ? 4.2 : this.elite ? 2.1 : this.type === 'tank' ? 1.5 : 0.9;
    g.effects.explosion(this.pos, this.def.color, scale, g.camera);
    g.audio.explode(this.type === 'dreadnought' || this.elite, g.audio.trackPan(this.pos, g.camera));

    // elite death nova
    if (this.elite) {
      g.effects.shock(this.pos, 0xffd166, 10, 160, 0.9);
      const d = g.player.pos.distanceTo(this.pos);
      if (d < 140 && g.player.alive) {
        g.player.takeDamage(40 * enemyDamageScale(this.wave, g.diff), this.pos);
      }
      g.hud?.toast('精英爆炸', 1);
    }

    // splitter children
    if (this.def.splitsInto) {
      for (let i = 0; i < 2; i++) {
        const off = new THREE.Vector3(i === 0 ? -1 : 1, Math.random() * 2 - 1, Math.random() * 2 - 1)
          .normalize()
          .multiplyScalar(this.radius + 3);
        this.manager.spawn(this.def.splitsInto, this.pos.clone().add(off), {
          wave: this.wave,
          noElite: true,
        });
      }
    }

    g.pickups.dropXp(this.pos, this.def.xp * (this.elite ? 2 : 1), this.def.color);
    if (Math.random() < 0.045) g.pickups.dropRepair(this.pos);

    g.registerKill(this);
    if (this.type === 'dreadnought') g.onBossKilled(this);

    this.manager.remove(this);
  }
}

// ------------------------------------------------------------------ Manager
export class EnemyManager {
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    this.list = [];
    this.boss = null;
    this.rng = Math.random;
  }

  get count() {
    return this.list.length;
  }

  spawn(type, pos, opts = {}) {
    const baseCap = this.game.maxEnemies || CONFIG.waves.maxEnemies;
    const cap = this.game.diff.id === 'overdrive' ? baseCap - 15 : baseCap;
    if (this.list.length >= cap) return null;
    const enemy = new Enemy(this, type, pos, opts);
    this.list.push(enemy);
    if (type === 'dreadnought') this.boss = enemy;
    return enemy;
  }

  spawnRandom(wave, player, level) {
    const pool = SPAWN_TABLE.filter((t) => wave >= t.from);
    if (!pool.length) return null;
    let total = 0;
    for (const t of pool) total += t.weight;
    let r = Math.random() * total;
    let type = pool[0].type;
    for (const t of pool) {
      r -= t.weight;
      if (r <= 0) {
        type = t.type;
        break;
      }
    }
    const dir = new THREE.Vector3(
      Math.random() * 2 - 1,
      Math.random() * 1.4 - 0.35,
      Math.random() * 2 - 1
    ).normalize();
    const dist = randRange(290, 400);
    const pos = player.pos.clone().addScaledVector(dir, dist);
    const R = CONFIG.arenaRadius - 60;
    if (pos.length() > R) pos.setLength(R);
    const elite = level >= 30 && Math.random() < 0.12;
    return this.spawn(type, pos, { wave, elite });
  }

  spawnBoss(wave, player) {
    const dir = player.forward
      .clone()
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), randRange(-0.55, 0.55))
      .normalize();
    const pos = player.pos.clone().addScaledVector(dir, 380);
    const R = CONFIG.arenaRadius - 80;
    if (pos.length() > R) pos.setLength(R);
    const boss = this.spawn('dreadnought', pos, { wave });
    if (boss) {
      this.game.hud?.showBoss(boss);
      this.game.audio.alarm();
      this.game.hud?.warning('無畏級旗艦 已進入空域');
    }
    return boss;
  }

  spawnAdds(boss, n) {
    for (let i = 0; i < n; i++) {
      const off = new THREE.Vector3(
        Math.random() * 2 - 1,
        Math.random() * 2 - 1,
        Math.random() * 2 - 1
      ).normalize().multiplyScalar(45);
      this.spawn('chaser', boss.pos.clone().add(off), { wave: boss.wave });
    }
  }

  nearest(pos, maxDist = Infinity) {
    let best = null;
    let bestD = maxDist * maxDist;
    for (const e of this.list) {
      if (!e.alive) continue;
      const d = e.pos.distanceToSquared(pos);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  within(pos, radius) {
    const r2 = radius * radius;
    const out = [];
    for (const e of this.list) {
      if (!e.alive) continue;
      if (e.pos.distanceToSquared(pos) < r2) out.push(e);
    }
    return out;
  }

  remove(enemy) {
    this.scene.remove(enemy.mesh);
    enemy.mesh.traverse((o) => {
      if (o.isSprite) o.material.dispose();
    });
    const i = this.list.indexOf(enemy);
    if (i >= 0) this.list.splice(i, 1);
    if (this.boss === enemy) {
      this.boss = null;
      this.game.hud?.hideBoss();
    }
  }

  clear() {
    for (const e of this.list) this.scene.remove(e.mesh);
    this.list.length = 0;
    this.boss = null;
  }

  update(dt, player) {
    const list = this.list;
    for (const e of list) e.update(dt, player);

    // simple separation so the swarm does not collapse into one point
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (!b.alive) continue;
        const min = a.radius + b.radius + 3;
        const dx = b.pos.x - a.pos.x;
        const dy = b.pos.y - a.pos.y;
        const dz = b.pos.z - a.pos.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > min * min || d2 < 1e-4) continue;
        const d = Math.sqrt(d2);
        const push = ((min - d) / min) * 26 * dt;
        const nx = dx / d, ny = dy / d, nz = dz / d;
        if (a.type !== 'dreadnought') {
          a.pos.x -= nx * push;
          a.pos.y -= ny * push;
          a.pos.z -= nz * push;
        }
        if (b.type !== 'dreadnought') {
          b.pos.x += nx * push;
          b.pos.y += ny * push;
          b.pos.z += nz * push;
        }
      }
    }

    if (this.boss) {
      this.game.hud?.updateBoss(this.boss.hp, this.boss.maxHp);
    }
  }
}
