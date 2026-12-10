// Keyboard + pointer-lock mouse input with a drag fallback.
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
    this.enabled = false;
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
      if (!this.enabled) return;
      if (this.locked) {
        this.lookX += e.movementX || 0;
        this.lookY += e.movementY || 0;
      } else if (this.dragging) {
        this.lookX += e.movementX || 0;
        this.lookY += e.movementY || 0;
      }
    };
    this._onDown = (e) => {
      if (this.onFirstInteract) this.onFirstInteract();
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

  requestLock() {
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
    return this.down('Space') || this.down('KeyF') || this.mouseDown;
  }

  /** Consume accumulated mouse look (radians handled by caller). */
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
    }
  }
}
