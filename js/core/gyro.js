// Device gyroscope (DeviceOrientation) aiming. Relative rotations are applied
// to the player's existing quaternion so touch/mouse look can still be used.
import * as THREE from '../../vendor/three.module.js';

const DEG = Math.PI / 180;
const Z_AXIS = new THREE.Vector3(0, 0, 1);
// Device frame -> camera frame correction (camera looks out the back of the phone).
const Q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));

export class GyroControls {
  constructor(game) {
    this.game = game;
    this.enabled = false;
    this.listening = false;
    this.prev = new THREE.Quaternion();
    this.cur = new THREE.Quaternion();
    this.pending = new THREE.Quaternion();
    this.delta = new THREE.Quaternion();
    this.camDelta = new THREE.Quaternion();
    this.C = new THREE.Quaternion();
    this.tmpQ = new THREE.Quaternion();
    this.euler = new THREE.Euler();
    this.projEuler = new THREE.Euler();
    this.axis = new THREE.Vector3();
    this.hasPrev = false;
    this.lastEventAt = 0;
    this.onUnavailable = null;
    this._unavailableTimer = null;
    this._onOrientation = (e) => this._handle(e);
    this._onScreenChange = () => {
      // alpha/beta/gamma conventions change with the screen; drop the reference
      // so a rotation of the device cannot produce one huge jump.
      this.clear();
    };
    window.addEventListener('orientationchange', this._onScreenChange);
    if (screen.orientation && screen.orientation.addEventListener) {
      screen.orientation.addEventListener('change', this._onScreenChange);
    }
  }

  async enable() {
    if (this.enabled) {
      this.setActive(true);
      return true;
    }
    if (typeof DeviceOrientationEvent === 'undefined') return false;
    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      try {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res !== 'granted') return false;
      } catch {
        return false;
      }
    }
    this.enabled = true;
    this.hasPrev = false;
    this.pending.identity();
    this.lastEventAt = 0;
    this.setActive(true);
    return true;
  }

  disable() {
    this.enabled = false;
    this.setActive(false);
    this.clearUnavailableTimer();
  }

  /** Start / stop listening without forgetting the enabled setting. */
  setActive(on) {
    this._listen(!!on && this.enabled);
    this.clear();
    if (!on) {
      this.clearUnavailableTimer();
    } else if (this.enabled && this.lastEventAt === 0) {
      this._armUnavailable();
    }
  }

  _listen(on) {
    if (on === this.listening) return;
    if (on) window.addEventListener('deviceorientation', this._onOrientation);
    else window.removeEventListener('deviceorientation', this._onOrientation);
    this.listening = on;
  }

  clear() {
    this.pending.identity();
    this.hasPrev = false;
  }

  _armUnavailable() {
    this.clearUnavailableTimer();
    // Only desktop browsers auto-disable. On phones/tablets sensor events may
    // legitimately start late (or the device may simply be lying still), so
    // turning the feature off by itself would look like a glitch.
    if (this.game.detectedTouch) return;
    this._unavailableTimer = setTimeout(() => {
      this._unavailableTimer = null;
      if (this.enabled && this.lastEventAt === 0) {
        this.enabled = false;
        this._listen(false);
        if (this.onUnavailable) this.onUnavailable();
      }
    }, 1900);
  }

  clearUnavailableTimer() {
    if (this._unavailableTimer) {
      clearTimeout(this._unavailableTimer);
      this._unavailableTimer = null;
    }
  }

  _isIOS() {
    const ua = navigator.userAgent || '';
    return /iPhone|iPad|iPod/.test(ua) ||
      (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
  }

  _screenAngle() {
    const wo = typeof window.orientation === 'number' ? window.orientation : null;
    // On iOS, window.orientation has historically been the reliable value
    // (screen.orientation.angle was wrong/opposite in Safari 16.4+).
    if (this._isIOS() && wo !== null) {
      // Some iPads (e.g. iPad 10 with a landscape-first layout) report 0 even
      // while the page is landscape. The DeviceOrientation frame is still
      // portrait-based, so treat that case as 90° or the yaw/pitch axes swap.
      if (wo === 0 && window.innerWidth > window.innerHeight) return 90;
      return wo;
    }
    if (screen.orientation && typeof screen.orientation.angle === 'number') {
      return screen.orientation.angle;
    }
    if (wo !== null) return wo;
    return window.innerWidth > window.innerHeight ? 90 : 0;
  }

  _handle(e) {
    if (!this.enabled || !this.listening) return;
    if (e.alpha === null || e.alpha === undefined || e.beta == null || e.gamma == null) return;
    if (this.lastEventAt === 0) this.clearUnavailableTimer();
    this.lastEventAt = performance.now();

    this.euler.set(e.beta * DEG, e.alpha * DEG, -e.gamma * DEG, 'YXZ');
    this.cur.setFromEuler(this.euler);

    const screenAngle =
      (this._screenAngle() + (this.game.settings.gyroAxisOffset || 0)) * DEG;
    // C maps the device frame to the camera frame (including screen rotation).
    this.C.copy(Q1).multiply(this.tmpQ.setFromAxisAngle(Z_AXIS, -screenAngle));

    if (this.hasPrev) {
      // Relative rotation in device-local space, then in camera-local space.
      this.delta.copy(this.prev).invert().multiply(this.cur);
      this.camDelta.copy(this.C).invert().multiply(this.delta).multiply(this.C);
      // Keep the shortest-arc hemisphere (delta events are tiny, but resets can flip w).
      if (this.camDelta.w < 0) {
        this.camDelta.x *= -1;
        this.camDelta.y *= -1;
        this.camDelta.z *= -1;
        this.camDelta.w *= -1;
      }
      // Aiming gyro is yaw + pitch by default. Roll is opt-in because it is the
      // main source of "my view tilted and never recovered" reports.
      if (!this.game.settings.gyroRoll) {
        this.projEuler.setFromQuaternion(this.camDelta, 'YXZ');
        this.projEuler.z = 0;
        this.camDelta.setFromEuler(this.projEuler);
      }

      let angle = 2 * Math.acos(Math.min(1, Math.abs(this.camDelta.w)));
      const sens = this.game.settings.gyroSensitivity ?? 1;
      if (angle > 0.0006 && angle < 0.5) {
        const sinHalf = Math.sin(angle / 2);
        if (sinHalf > 1e-6) {
          this.axis
            .set(this.camDelta.x, this.camDelta.y, this.camDelta.z)
            .divideScalar(sinHalf);
          angle *= sens;
          this.camDelta.setFromAxisAngle(this.axis, angle);
          this.pending.multiply(this.camDelta);
          this.pending.normalize();
        }
      }
    }
    this.prev.copy(this.cur);
    this.hasPrev = true;
  }

  /** Take the accumulated gyro rotation for this frame. */
  consume(out) {
    if (!this.enabled) return false;
    const angle = 2 * Math.acos(Math.min(1, Math.abs(this.pending.w)));
    if (angle < 0.0002 || angle > 1.2) {
      this.pending.identity();
      return false;
    }
    out.copy(this.pending);
    this.pending.identity();
    return true;
  }
}
