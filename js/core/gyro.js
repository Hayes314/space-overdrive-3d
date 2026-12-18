// Device gyroscope (DeviceOrientation) aiming. The current device attitude is
// compared with the attitude captured when gyro aiming started, so the result
// is an absolute (attitude-hold) rotation instead of an integrated rate. This
// keeps the view steady when the device is held tilted and avoids the drift /
// gimbal-jump buildup that made it behave like a held joystick near steep
// angles.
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
    this.cur = new THREE.Quaternion();
    this.prev = new THREE.Quaternion();
    this.qRef = new THREE.Quaternion();
    this.Cref = new THREE.Quaternion();
    this.reference = new THREE.Quaternion();
    this.target = new THREE.Quaternion();
    this.delta = new THREE.Quaternion();
    this.eventDelta = new THREE.Quaternion();
    this.camDelta = new THREE.Quaternion();
    this.C = new THREE.Quaternion();
    this.tmpQ = new THREE.Quaternion();
    this.euler = new THREE.Euler();
    this.projEuler = new THREE.Euler();
    this.axis = new THREE.Vector3();
    this.calibrated = false;
    this.calibrationId = 0;
    this.lastEventAt = 0;
    this.onUnavailable = null;
    this._unavailableTimer = null;
    this._onOrientation = (e) => this._handle(e);
    this._onScreenChange = () => {
      // alpha/beta/gamma conventions change with the screen orientation. Start
      // a fresh reference so the screen rotation cannot create a huge jump.
      this.recalibrate();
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
    this.calibrated = false;
    this.reference.identity();
    this.calibrationId++;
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

  /** Forget the current reference; the next sensor event becomes the new neutral. */
  recalibrate() {
    this.calibrated = false;
    this.reference.identity();
    this.calibrationId++;
  }

  // Older callers used clear(); keep it as recalibration by another name.
  clear() {
    this.recalibrate();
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

    if (!this.calibrated) {
      this.qRef.copy(this.cur);
      this.Cref.copy(this.C);
      this.prev.copy(this.cur);
      this.reference.identity();
      this.calibrated = true;
      this.calibrationId++;
      return;
    }

    // Reject a single event that jumps far (e.g. a Safari alpha flip near
    // beta = ±90°) instead of integrating it as a huge view rotation.
    this.eventDelta.copy(this.prev).invert().multiply(this.cur);
    const eventAngle = 2 * Math.acos(Math.min(1, Math.abs(this.eventDelta.w)));
    this.prev.copy(this.cur);
    if (eventAngle > 0.35) return;

    // Attitude relative to the reference. No accumulation, so holding the
    // device at a raised angle no longer keeps pitching the view.
    this.delta.copy(this.qRef).invert().multiply(this.cur);
    this.camDelta.copy(this.Cref).invert().multiply(this.delta).multiply(this.Cref);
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
    if (angle > 1e-5 && angle < Math.PI - 1e-3) {
      const sinHalf = Math.sin(angle / 2);
      if (sinHalf > 1e-6) {
        this.axis
          .set(this.camDelta.x, this.camDelta.y, this.camDelta.z)
          .divideScalar(sinHalf);
        // Clamp below a half turn so a high sensitivity + large tilt cannot
        // wrap around and make the rate suddenly reverse.
        angle = Math.min(angle * sens, Math.PI - 0.05);
        this.target.setFromAxisAngle(this.axis, angle);
        // Light filtering: removes sensor jitter without introducing a rate.
        this.reference.slerp(this.target, 0.7);
        this.reference.normalize();
      }
    }
  }
}
