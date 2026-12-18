// Keyboard + mouse (pointer lock) + touch input.
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set(); // edge-triggered this frame
    this.lookX = 0;
    this.lookY = 0;
    this.locked = false;
    this.dragging = false;
    this.mouseDown = false;
    this.mouseSeen = false;
    this.autoFire = false;
    this.autoForward = false;
    this.enabled = false;
    this.touchMode = false;
    // Written by TouchControls; joystick axes are -1..1, +y = forward.
    this.touch = { moveX: 0, moveY: 0, fire: false, boost: false };
    this.onLockChange = null;
    this.onFirstInteract = null;

    this._onKeyDown = (e) => {
      if (e.repeat) return;
      const code = e.code;
      if (
        ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(code) &&
        this.enabled
      ) {
        e.preventDefault();
      }
      this.keys.add(code);
      this.pressed.add(code);
      if (this.onFirstInteract) this.onFirstInteract();
    };
    this._onKeyUp = (e) => this.keys.delete(e.code);
    this._onMouseMove = (e) => {
      if (e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents) return;
      const mx = e.movementX || 0;
      const my = e.movementY || 0;
      if (mx || my) this.mouseSeen = true;
      if (!this.enabled) return;
      if (this.locked || this.dragging) {
        this.lookX += mx;
        this.lookY += my;
      }
    };
    this._onDown = (e) => {
      if (this.onFirstInteract) this.onFirstInteract();
      if (e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents) return;
      // In auto/touch mode a hybrid device's mouse still works once we see it.
      if (this.touchMode && !this.mouseSeen) return;
      if (e.button === 0) {
        this.pressed.add('Mouse0');
        this.dragging = true;
        this.mouseDown = true;
      }
    };
    this._onUp = (e) => {
      if (e.button === 0) {
        this.pressed.delete('Mouse0');
        this.dragging = false;
        this.mouseDown = false;
      }
    };
    this._onLock = () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (this.onLockChange) this.onLockChange(this.locked);
    };
    this._onBlur = () => this.keys.clear();

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('mousedown', this._onDown);
    window.addEventListener('mouseup', this._onUp);
    window.addEventListener('blur', this._onBlur);
    document.addEventListener('pointerlockchange', this._onLock);
    window.addEventListener('contextmenu', (e) => {
      if (this.enabled) e.preventDefault();
    });
  }

  setTouchMode(on) {
    this.touchMode = !!on;
    if (on) {
      this.releaseLock();
      this.mouseDown = false;
      this.dragging = false;
    }
  }

  requestLock() {
    if (this.touchMode) return;
    if (document.pointerLockElement !== this.canvas && this.canvas.requestPointerLock) {
      const p = this.canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    }
  }

  releaseLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  down(code) {
    return this.keys.has(code);
  }

  fireHeld() {
    return this.autoFire || this.down('Space') || this.down('KeyF') || this.mouseDown || (this.touchMode && this.touch.fire);
  }

  boostHeld() {
    return this.down('ShiftLeft') || this.down('ShiftRight') || (this.touchMode && this.touch.boost);
  }

  /** Combined analog movement from keyboard + virtual stick. */
  moveAxes() {
    let fwd =
      (this.down('KeyW') || this.down('ArrowUp') ? 1 : 0) -
      (this.down('KeyS') || this.down('ArrowDown') ? 1 : 0);
    let side =
      (this.down('KeyD') || this.down('ArrowRight') ? 1 : 0) -
      (this.down('KeyA') || this.down('ArrowLeft') ? 1 : 0);
    if (this.touchMode) {
      fwd += this.touch.moveY;
      side += this.touch.moveX;
    }
    // Auto-forward keeps the throttle open. Pulling back (keyboard or stick)
    // still overrides it, so the player can brake or reverse when needed.
    if (this.autoForward && fwd >= 0) fwd = 1;
    return {
      fwd: fwd < -1 ? -1 : fwd > 1 ? 1 : fwd,
      side: side < -1 ? -1 : side > 1 ? 1 : side,
    };
  }

  verticalAxis() {
    return (this.down('KeyE') ? 1 : 0) - (this.down('KeyQ') ? 1 : 0);
  }

  /** Consume accumulated look delta in pixels (touch) / points (mouse). */
  consumeLook() {
    const x = this.lookX;
    const y = this.lookY;
    this.lookX = 0;
    this.lookY = 0;
    return { x, y };
  }

  endFrame() {
    this.pressed.clear();
  }

  setEnabled(on) {
    this.enabled = on;
    if (!on) {
      this.keys.clear();
      this.pressed.clear();
      this.dragging = false;
      this.mouseDown = false;
      this.touch.fire = false;
      this.touch.boost = false;
      this.touch.moveX = 0;
      this.touch.moveY = 0;
    }
  }
}
