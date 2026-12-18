// First-person player ship: 6DOF-ish flight, weapons, shields, companions.
import * as THREE from '../../vendor/three.module.js';
import { CONFIG } from '../config.js';
import { createStats, UPGRADES, applyUpgrade } from '../systems/upgrades.js';
import { xpForLevel } from '../systems/progression.js';
import { clamp, damp } from '../core/mathx.js';
import { Cockpit } from './cockpit.js';
import { glowSprite } from '../core/assets.js';
import { shipModel, hullMaterial, glowMaterial, edgeMaterial } from './shipmodels.js';

const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const tmpC = new THREE.Vector3();
const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);
const tmpMuzzle = new THREE.Vector3();
const tmpCamOffset = new THREE.Vector3();
const SHIP_MUZZLES = [
  new THREE.Vector3(-2.2, -0.1, -3.6),
  new THREE.Vector3(2.2, -0.1, -3.6),
];
const THIRD_BACK = 30;
const THIRD_UP = 3.2;

export class Player {
  constructor(game) {
    this.game = game;
    this.camera = game.camera;
    this.pos = new THREE.Vector3(0, 0, 0);
    this.vel = new THREE.Vector3();
    // Full 6DOF orientation: no pitch clamp, so the view can roll straight
    // through the north/south poles instead of getting stuck on an axis.
    this.orientation = new THREE.Quaternion();
    this.rollQuat = new THREE.Quaternion();
    this.lookResidual = new THREE.Vector2(); // x = pitch rad/s, y = yaw rad/s
    this.lookIdle = 0;
    this._q = new THREE.Quaternion();
    this._gyroQ = new THREE.Quaternion();
    this._gyroBase = new THREE.Quaternion();
    this._gyroKPrev = new THREE.Quaternion();
    this._gyroInv = new THREE.Quaternion();
    this._gyroId = -1;
    this._gyroEuler = new THREE.Euler();
    this.roll = 0;
    this.alive = true;

    this.base = CONFIG.player;
    this.stats = createStats(this.base);
    this.hull = this.stats.maxHull;
    this.shield = this.stats.maxShield;
    this.boost = this.base.boostMax;
    this.xp = 0;
    this.level = 1;
    this.xpNeed = 1; // set by Game
    this.owned = {};

    this.fireTimer = 0;
    this.muzzleIndex = 0;
    this.boosting = false;
    this.thrust = 0;
    this.shieldDelay = 0;
    this.invuln = 0;
    this.shake = 0;
    this.shakeVec = new THREE.Vector3();
    this.hitFlash = 0;

    this.cockpit = new Cockpit(this.camera);
    this.forward = new THREE.Vector3(0, 0, -1);
    this.right = new THREE.Vector3(1, 0, 0);
    this.up = new THREE.Vector3(0, 1, 0);

    this.thirdPerson = !!game.settings?.thirdPerson;
    this.ship = new THREE.Group();
    // Ship models are authored nose-up (+Z); the player's forward is -Z, so
    // flip the visual 180° around Y. This keeps nose forward and engines
    // toward the chase camera (clear front/back in third person).
    this.shipVisual = new THREE.Group();
    this.shipVisual.rotation.y = Math.PI;
    this.ship.add(this.shipVisual);
    const model = shipModel('player');
    if (model) {
      this.shipVisual.add(new THREE.Mesh(model.hull, hullMaterial('player', false)));
      if (model.glow) this.shipVisual.add(new THREE.Mesh(model.glow, glowMaterial()));
      if (model.edges) this.shipVisual.add(new THREE.LineSegments(model.edges, edgeMaterial('player', 0x7fefff)));
    }
    const shipHalo = glowSprite(0x5ce8ff, 9, 0.22);
    shipHalo.position.z = 6.4;
    this.ship.add(shipHalo);
    // Two bright engine glows so the rear of the fighter reads clearly.
    for (const sx of [-1.05, 1.05]) {
      const engineGlow = glowSprite(0x5ce8ff, 3.4, 0.75);
      engineGlow.position.set(sx, -0.15, 6.1);
      this.ship.add(engineGlow);
    }
    this.ship.visible = false;
    game.scene.add(this.ship);

    this.drones = [];
    this.blades = [];
    this.companionGroup = new THREE.Group();
    game.scene.add(this.companionGroup);
    this._buildCompanions();

    this.engineTimer = 0;
    this.camera.position.copy(this.pos);
  }

  reset() {
    this.base = CONFIG.player;
    this.stats = createStats(this.base);
    this.pos.set(0, 0, 0);
    this.vel.set(0, 0, 0);
    this.orientation.identity();
    this.lookResidual.set(0, 0);
    this.lookIdle = 0;
    this._gyroId = -1;
    this._gyroBase.identity();
    this._gyroKPrev.identity();
    this.roll = 0;
    this.hull = this.stats.maxHull;
    this.shield = this.stats.maxShield;
    this.boost = this.base.boostMax;
    this.xp = 0;
    this.level = 1;
    this.owned = {};
    this.alive = true;
    this.fireTimer = 0;
    this.invuln = 1.2;
    this.shakeVec.set(0, 0, 0);
    this.shieldDelay = 0;
    this.shake = 0;
    this._buildCompanions();
    this.syncCamera();
  }

  // ---------------------------------------------------------------- stats
  snapshotRun() {
    const q = this.orientation;
    return {
      level: this.level,
      xp: this.xp,
      xpNeed: this.xpNeed,
      owned: { ...this.owned },
      hull: this.hull,
      shield: this.shield,
      boost: this.boost,
      pos: [this.pos.x, this.pos.y, this.pos.z],
      vel: [this.vel.x, this.vel.y, this.vel.z],
      orientation: [q.x, q.y, q.z, q.w],
      roll: this.roll,
    };
  }

  restoreRun(data) {
    const safe = data && typeof data === 'object' ? data : {};
    const num = (v, fallback) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
    this.stats = createStats(this.base);
    this.owned = {};
    const owned = safe.owned && typeof safe.owned === 'object' ? safe.owned : {};
    for (const def of UPGRADES) {
      const lv = Math.max(0, Math.min(def.max, Math.floor(num(owned[def.id], 0))));
      for (let i = 0; i < lv; i++) applyUpgrade(this.stats, def.id, i);
      if (lv > 0) this.owned[def.id] = lv;
    }
    this.level = Math.max(1, Math.min(999, Math.floor(num(safe.level, 1))));
    this.xp = Math.max(0, num(safe.xp, 0));
    this.xpNeed = xpForLevel(this.level);
    this.hull = clamp(num(safe.hull, this.stats.maxHull), 0, this.stats.maxHull);
    this.shield = clamp(num(safe.shield, this.stats.maxShield), 0, this.stats.maxShield);
    this.boost = clamp(num(safe.boost, this.base.boostMax), 0, this.base.boostMax);
    this.roll = num(safe.roll, 0);
    if (Array.isArray(safe.pos) && safe.pos.length >= 3 && safe.pos.slice(0, 3).every(Number.isFinite)) {
      this.pos.fromArray(safe.pos, 0);
    } else {
      this.pos.set(0, 0, 0);
    }
    if (Array.isArray(safe.vel) && safe.vel.length >= 3 && safe.vel.slice(0, 3).every(Number.isFinite)) {
      this.vel.fromArray(safe.vel, 0);
    } else {
      this.vel.set(0, 0, 0);
    }
    if (
      Array.isArray(safe.orientation) &&
      safe.orientation.length >= 4 &&
      safe.orientation.slice(0, 4).every(Number.isFinite)
    ) {
      this.orientation.fromArray(safe.orientation, 0);
      if (this.orientation.lengthSq() < 1e-8) this.orientation.identity();
      else this.orientation.normalize();
    } else {
      this.orientation.identity();
    }
    this.invuln = 1.5;
    this.alive = true;
    this.fireTimer = 0;
    this._buildCompanions();
    this._updateBasis();
    this.syncCamera();
  }

  applyUpgrade(def) {
    const prevMaxHull = this.stats.maxHull;
    const prevMaxShield = this.stats.maxShield;
    const level = this.owned[def.id] || 0;
    def.apply(this.stats, level);
    this.owned[def.id] = level + 1;
    if (this.stats.maxHull > prevMaxHull) this.hull += this.stats.maxHull - prevMaxHull;
    if (this.stats.maxShield > prevMaxShield) this.shield += this.stats.maxShield - prevMaxShield;
    if (def.id === 'repair') this.hull = Math.min(this.stats.maxHull, this.hull + this.stats.maxHull * 0.45);
    this.hull = Math.min(this.hull, this.stats.maxHull);
    this.shield = Math.min(this.shield, this.stats.maxShield);
    this._buildCompanions();
  }

  heal(n) {
    this.hull = Math.min(this.stats.maxHull, this.hull + n);
  }

  // ---------------------------------------------------------------- update
  update(dt, input) {
    if (!this.alive) {
      this.cockpit.update(dt, 0, false);
      return;
    }
    this._look(input, dt);
    this._move(dt, input);
    this._weapon(dt, input);
    this._regen(dt);
    this._companions(dt);
    this._syncCamera(dt);

    this.invuln = Math.max(0, this.invuln - dt);
    this.shake = Math.max(0, this.shake - dt * 3.2);
    this.hitFlash = Math.max(0, this.hitFlash - dt * 5);
    const speed01 = clamp(this.vel.length() / this.base.boostSpeed, 0, 1);
    this.cockpit.update(dt, speed01, this.boosting);

    this.engineTimer -= dt;
    if (this.engineTimer <= 0) {
      this.engineTimer = 0.1;
      this.game.audio.setEngine(clamp(this.vel.length() / this.base.maxSpeed, 0, 1.4), this.boosting ? 1 : 0);
    }
  }

  _rotateLocal(yaw, pitch) {
    if (yaw) {
      this._q.setFromAxisAngle(AXIS_Y, yaw);
      this.orientation.multiply(this._q);
    }
    if (pitch) {
      this._q.setFromAxisAngle(AXIS_X, pitch);
      this.orientation.multiply(this._q);
    }
  }

  _gyroRate(gyro, dt) {
    this._gyroEuler.setFromQuaternion(gyro.reference, 'YXZ');
    const dead = 0.015; // ~0.9° neutral dead zone
    const max = 1.0; // tilt beyond ~57° does not add more rate
    const gain = 2.4; // rad/s of camera rotation per rad of tilt
    const shape = (v) => {
      const sign = v < 0 ? -1 : 1;
      return sign * Math.min(max, Math.max(0, Math.abs(v) - dead));
    };
    const pitch = shape(this._gyroEuler.x);
    const yaw = shape(this._gyroEuler.y);
    const roll = this.game.settings.gyroRoll ? shape(this._gyroEuler.z) : 0;
    if (pitch === 0 && yaw === 0 && roll === 0) return;
    const k = gain * dt;
    this._gyroQ.setFromEuler(this._gyroEuler.set(pitch * k, yaw * k, roll * k, 'YXZ'));
    this.orientation.multiply(this._gyroQ);
  }

  _updateBasis() {
    this.forward.set(0, 0, -1).applyQuaternion(this.orientation);
    this.right.set(1, 0, 0).applyQuaternion(this.orientation);
    this.up.set(0, 1, 0).applyQuaternion(this.orientation);
  }

  _look(input, dt = 0.016) {
    const look = input.consumeLook();
    const baseSens = input.touchMode ? 0.0046 : 0.0021;
    const sens = baseSens * (this.game.settings.sensitivity ?? 1);
    const inv = this.game.settings.invertY ? -1 : 1;
    const yawDelta = -look.x * sens;
    const pitchDelta = -look.y * sens * inv;

    if (yawDelta !== 0 || pitchDelta !== 0) {
      // Direct 1:1 rotation about the camera's own axes. No pitch clamp.
      this._rotateLocal(yawDelta, pitchDelta);
      // Remember the angular velocity for a light release glide.
      const frame = Math.max(dt, 1 / 240);
      const glide = input.touchMode ? 0.07 : 0.12;
      this.lookResidual.set(pitchDelta / frame, yawDelta / frame).multiplyScalar(glide);
      if (this.lookResidual.lengthSq() > 3.24) this.lookResidual.setLength(1.8);
      this.lookIdle = 0;
    } else {
      this.lookIdle += 1;
      // Only glide after the pointer has actually stopped, so aiming stays 1:1.
      if (this.lookIdle >= 2 && this.lookResidual.lengthSq() > 0.0004) {
        this._rotateLocal(this.lookResidual.y * dt, this.lookResidual.x * dt);
        this.lookResidual.multiplyScalar(Math.exp(-7 * dt));
      }
    }
    // Gyro aiming.
    // "rate" (default): the tilt away from the neutral device attitude drives
    //   a rotation rate, like a flight stick. Hold the device raised and the
    //   aircraft keeps rotating; return it to neutral to stop.
    // "hold": the tilt maps to a fixed attitude, like moving a model aircraft.
    const gyro = this.game.gyro;
    if (gyro && gyro.enabled) {
      if (gyro.calibrated) {
        const mode = this.game.settings.gyroMode || 'rate';
        if (mode === 'rate') {
          this._gyroRate(gyro, dt);
        } else {
          if (this._gyroId !== gyro.calibrationId) {
            this._gyroId = gyro.calibrationId;
            this._gyroBase.copy(this.orientation);
            this._gyroKPrev.identity();
          }
          // Absorb mouse/touch rotation, then apply the held gyro attitude.
          this._gyroInv.copy(this._gyroKPrev).invert();
          this._gyroBase.copy(this.orientation).multiply(this._gyroInv);
          this._gyroKPrev.copy(gyro.reference);
          this.orientation.copy(this._gyroBase).multiply(this._gyroKPrev);
        }
      } else {
        // Waiting for the first sensor event after (re)enabling/recalibrating.
        this._gyroId = gyro.calibrationId;
        this._gyroBase.copy(this.orientation);
        this._gyroKPrev.identity();
      }
    }
    this.orientation.normalize();
    this._updateBasis();
  }

  _move(dt, input) {
    const f = this.forward;
    const r = this.right;

    const axes = input.moveAxes();
    const fwd = axes.fwd;
    const side = axes.side;
    const upAxis = input.verticalAxis();
    this.thrust = fwd;

    const wantBoost = input.boostHeld();
    this.boosting = wantBoost && this.boost > 1 && fwd > 0.05;
    if (this.boosting) {
      this.boost = Math.max(0, this.boost - this.base.boostDrain * dt);
    } else {
      this.boost = Math.min(this.base.boostMax, this.boost + this.base.boostRegen * dt);
    }

    const accel = this.base.accel * this.stats.accelMul * (this.boosting ? 2.4 : 1);
    if (fwd !== 0) this.vel.addScaledVector(f, accel * dt * fwd * (fwd < 0 ? 0.55 : 1));
    if (side !== 0) this.vel.addScaledVector(r, this.base.strafeAccel * this.stats.accelMul * dt * side);
    if (upAxis !== 0) this.vel.addScaledVector(this.up, this.base.strafeAccel * 0.85 * dt * upAxis);

    // drag + speed clamp
    const dragK = Math.exp(-this.base.drag * dt);
    this.vel.multiplyScalar(dragK);
    const maxSpeed =
      (this.boosting ? this.base.boostSpeed : this.base.maxSpeed) * this.stats.speedMul;
    const sp = this.vel.length();
    if (sp > maxSpeed) this.vel.multiplyScalar(maxSpeed / sp);
    if (fwd < 0 && this.vel.dot(f) < -this.base.reverseSpeed) {
      // limit reverse
      const back = this.vel.dot(f);
      this.vel.addScaledVector(f, -back - this.base.reverseSpeed);
    }

    this.pos.addScaledVector(this.vel, dt);

    if (this.game.mapMode === 'infinite') {
      // Infinite space has no wall; resolve collisions with generated landmarks.
      this.game.infinite?.resolveSphere(this.pos, this.vel, CONFIG.player.radius);
    } else {
      // soft arena boundary
      const dist = this.pos.length();
      const R = CONFIG.arenaRadius - 8;
      if (dist > R) {
        this.pos.multiplyScalar(R / dist);
        const n = tmpA.copy(this.pos).normalize();
        const outward = this.vel.dot(n);
        if (outward > 0) this.vel.addScaledVector(n, -outward * 1.05);
        this.game.hud?.toast('⚠ 已達空域邊界', 1.2);
      }
    }

    // visual bank
    const bankTarget = -side * 0.17 - this.vel.dot(r) * 0.0011;
    this.roll = damp(this.roll, bankTarget, 6, dt);
  }

  _weapon(dt, input) {
    this.fireTimer -= dt;
    if (!input.fireHeld() || this.fireTimer > 0) return;
    const st = this.stats;
    this.fireTimer = Math.max(0.035, st.fireInterval);
    this.camera.updateMatrixWorld();
    const shots = 1 + st.multishot;
    const spreadStep = 0.018;
    const assist = this.game.settings.aimAssist ? this.game.aimAssistTarget() : null;
    const assistFactor = input.touchMode ? 0.72 : 0.5;
    for (let i = 0; i < shots; i++) {
      const offset = (i - (shots - 1) / 2) * spreadStep + (Math.random() - 0.5) * st.spread;
      const dir = this.aimDirection(offset, (Math.random() - 0.5) * st.spread * 0.8);
      const muzzle = this.muzzleWorld(this.muzzleIndex % 2);
      if (assist && assist.alive) {
        const toTarget = tmpC.copy(assist.pos).sub(muzzle).normalize();
        dir.lerp(toTarget, assistFactor).normalize();
      }
      const crit = Math.random() < st.critChance;
      const dmg = st.damage * (crit ? st.critMult : 1);
      this.game.projectiles.firePlayer(muzzle, dir, dmg, {
        crit,
        pierce: st.pierce,
        size: st.boltSize,
      });
      this.shake = Math.max(this.shake, 0.06);
      this.game.audio.laser(-0.15 + (i / Math.max(1, shots - 1)) * 0.3);
      this.muzzleIndex++;
    }
    this.cockpit.fire(this.muzzleIndex);
    this.game.hud?.kick();
  }

  aimDirection(yawOffset = 0, pitchOffset = 0) {
    const dir = this.forward.clone();
    if (yawOffset) dir.applyAxisAngle(this.up, yawOffset);
    if (pitchOffset) {
      const axis = new THREE.Vector3().crossVectors(this.forward, this.up).normalize();
      dir.applyAxisAngle(axis, pitchOffset);
    }
    return dir.normalize();
  }

  muzzleWorld(index) {
    return tmpMuzzle.copy(SHIP_MUZZLES[index % 2]).applyQuaternion(this.orientation).add(this.pos);
  }

  _regen(dt) {
    this.shieldDelay = Math.max(0, this.shieldDelay - dt);
    if (this.shieldDelay <= 0 && this.shield < this.stats.maxShield) {
      this.shield = Math.min(
        this.stats.maxShield,
        this.shield + this.base.shieldRegen * this.stats.shieldRegenMul * dt
      );
    }
    this.hull = Math.min(this.hull, this.stats.maxHull);
  }

  _syncCamera(dt) {
    const baseFov = this.game.baseFov || CONFIG.fov;
    const targetFov = baseFov + (this.boosting ? 7 : 0) + this.speed01 * 2;
    if (Math.abs(this.camera.fov - targetFov) > 0.02) {
      this.camera.fov = damp(this.camera.fov, targetFov, 4.5, dt);
      this.camera.updateProjectionMatrix();
    }
    const shakeAmt = this.shake * 0.5 + (this.boosting ? 0.02 : 0);
    if (shakeAmt > 0.001) {
      this.shakeVec.set(
        (Math.random() - 0.5) * shakeAmt,
        (Math.random() - 0.5) * shakeAmt,
        (Math.random() - 0.5) * shakeAmt
      );
    } else this.shakeVec.multiplyScalar(0.85);
    this._applyCamera();
  }

  syncCamera() {
    this._updateBasis();
    this._applyCamera();
  }

  setThirdPerson(on) {
    this.thirdPerson = !!on;
    this._applyCamera();
  }

  _applyCamera() {
    this.rollQuat.setFromAxisAngle(AXIS_Z, this.roll);
    // Always keep the player ship in sync (it is hidden in first person).
    this.ship.position.copy(this.pos);
    this.ship.quaternion.copy(this.orientation).multiply(this.rollQuat);
    if (this.thirdPerson) {
      // Orbit the camera around the ship itself. The offset is transformed by
      // the ship's full orientation (including bank/roll), so every rotation
      // axis passes through the aircraft, never through the camera.
      tmpCamOffset.set(0, THIRD_UP, THIRD_BACK)
        .applyQuaternion(this.orientation)
        .applyQuaternion(this.rollQuat);
      this.camera.position.copy(this.pos).add(tmpCamOffset).add(this.shakeVec);
    } else {
      this.camera.position.copy(this.pos).add(this.shakeVec);
    }
    this.camera.quaternion.copy(this.orientation).multiply(this.rollQuat);
    this.camera.up.set(0, 1, 0);
  }

  addShake(v) {
    this.shake = Math.max(this.shake, v);
  }

  // ---------------------------------------------------------------- damage
  takeDamage(amount, sourcePos = null) {
    if (!this.alive || this.invuln > 0) return false;
    if (this.game.godMode) return false;
    let dmg = amount;
    if (this.shield > 0) {
      const absorbed = Math.min(this.shield, dmg);
      this.shield -= absorbed;
      dmg -= absorbed;
    }
    if (dmg > 0) this.hull -= dmg;
    this.invuln = this.base.invulnAfterHit;
    this.shieldDelay = this.base.shieldRegenDelay;
    this.addShake(clamp(0.35 + amount * 0.012, 0.3, 1.6));
    this.hitFlash = 1;
    this.game.audio.damage();
    this.game.hud?.damage(amount, sourcePos);
    if (sourcePos) {
      // knockback away from the impact
      const away = tmpB.copy(this.pos).sub(sourcePos).normalize();
      this.vel.addScaledVector(away, 14);
    }
    if (this.hull <= 0) {
      this.hull = 0;
      this.alive = false;
      this.game.onPlayerDeath();
    }
    return true;
  }

  // ---------------------------------------------------------------- companions
  _buildCompanions() {
    while (this.drones.length > this.stats.drones) {
      const d = this.drones.pop();
      this.companionGroup.remove(d.mesh);
    }
    while (this.drones.length < this.stats.drones) {
      const mesh = makeDroneMesh();
      this.companionGroup.add(mesh);
      this.drones.push({ mesh, cooldown: Math.random() * 0.5, angle: 0 });
    }
    while (this.blades.length > this.stats.blades) {
      const b = this.blades.pop();
      this.companionGroup.remove(b.mesh);
    }
    while (this.blades.length < this.stats.blades) {
      const mesh = makeBladeMesh();
      this.companionGroup.add(mesh);
      this.blades.push({ mesh, angle: (this.blades.length / Math.max(1, this.stats.blades)) * Math.PI * 2 });
    }
  }

  _companions(dt) {
    if (!this.drones.length && !this.blades.length) return;
    const enemies = this.game.enemies;
    for (let i = 0; i < this.drones.length; i++) {
      const d = this.drones[i];
      d.angle += dt * 1.5;
      const a = d.angle + (i / this.drones.length) * Math.PI * 2;
      const orbit = 8 + Math.sin(a * 2) * 1.5;
      const offset = tmpA
        .copy(this.right)
        .multiplyScalar(Math.cos(a) * orbit)
        .addScaledVector(this.up, 2.6 + Math.sin(a * 2) * 1.2)
        .addScaledVector(this.forward, Math.sin(a) * orbit);
      d.mesh.position.copy(this.pos).add(offset);
      const target = enemies.nearest(d.mesh.position, 260);
      if (target) {
        d.mesh.lookAt(target.pos);
      } else {
        d.mesh.lookAt(tmpB.copy(this.pos).addScaledVector(this.forward, 20));
      }
      d.mesh.rotateY(Math.sin(this.game.time * 3 + i) * 0.02);
      d.cooldown -= dt;
      if (target && d.cooldown <= 0) {
        d.cooldown = 0.82;
        const dir = tmpC.copy(target.pos).sub(d.mesh.position).normalize();
        this.game.projectiles.fireDrone(d.mesh.position.clone(), dir, this.stats.damage * 0.5);
        this.game.audio.laser(0.2);
      }
    }
    for (let i = 0; i < this.blades.length; i++) {
      const b = this.blades[i];
      const speed = 2.1 + i * 0.06;
      b.angle += dt * speed;
      const off = tmpA
        .copy(this.right)
        .multiplyScalar(Math.cos(b.angle) * 6.4)
        .addScaledVector(this.up, Math.sin(b.angle) * 6.4)
        .addScaledVector(this.forward, -1.2);
      b.mesh.position.copy(this.pos).add(off);
      b.mesh.rotation.z += dt * 6;
      b.mesh.rotation.x += dt * 2.4;
      b.mesh.visible = true;
      // damage nearby enemies
      const near = enemies.within(b.mesh.position, 4.2);
      for (const e of near) {
        if (e.bladeCd > 0) continue;
        e.bladeCd = 0.24;
        this.game.damageEnemy(e, this.stats.damage * 1.05, { crit: false, source: 'blade' });
      }
      // slice enemy bullets
      this.game.projectiles.slashAt(b.mesh.position, 4.6);
    }
    void enemies;
  }

  get speed01() {
    return clamp(this.vel.length() / this.base.boostSpeed, 0, 1);
  }
}

function makeDroneMesh() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.55, 0),
    new THREE.MeshStandardMaterial({ color: 0x0d2230, emissive: 0x0b6b8a, metalness: 0.7, roughness: 0.35 })
  );
  g.add(body);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.7, 0.045, 4, 16),
    new THREE.MeshBasicMaterial({ color: 0x5ce6ff })
  );
  ring.rotation.x = Math.PI / 2;
  g.add(ring);
  const glow = glowSprite(0x4fd8ff, 3.2, 0.55);
  glow.position.z = 0.1;
  g.add(glow);
  return g;
}

function makeBladeMesh() {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0x9ef6ff });
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), mat);
  core.scale.set(0.35, 1.9, 0.35);
  g.add(core);
  const glow = glowSprite(0x6ff0ff, 5.5, 0.75);
  g.add(glow);
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.9, 0.035, 4, 24),
    new THREE.MeshBasicMaterial({ color: 0xd6fbff, transparent: true, opacity: 0.7 })
  );
  halo.rotation.x = Math.PI / 2;
  g.add(halo);
  return g;
}
