// Touch / iPad controls: floating movement stick, drag-look, fire & boost.
export class TouchControls {
  constructor(game) {
    this.game = game;
    this.input = game.input;
    this.canvas = game.canvas;
    this.enabled = false;
    this.stickId = null;
    this.lookId = null;
    this.stickCenter = { x: 0, y: 0 };
    this.lookLast = { x: 0, y: 0 };
    this.radius = 54;

    this.root = document.getElementById('touch-ui');
    this.stick = document.getElementById('touch-stick');
    this.knob = document.getElementById('touch-knob');
    this.fireBtn = document.getElementById('touch-fire');
    this.boostBtn = document.getElementById('touch-boost');
    this.autoBtn = document.getElementById('touch-auto');
    this.forwardBtn = document.getElementById('touch-forward');
    this.hint = document.getElementById('touch-hint');
    this.lastTouchAt = 0;

    this._bindCanvas();
    this._bindButtons();
    if (this.root) this.root.classList.add('hidden');
  }

  setAutoFire(on) {
    if (this.autoBtn) {
      this.autoBtn.classList.toggle('active', !!on);
      this.autoBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  setAutoForward(on) {
    if (this.forwardBtn) {
      this.forwardBtn.classList.toggle('active', !!on);
      this.forwardBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  setEnabled(on) {
    this.enabled = !!on;
    if (!on) this.reset();
    if (this.root) this.root.classList.toggle('hidden', !on);
    if (on && this.hint) {
      this.hint.classList.add('show');
      clearTimeout(this._hintTimer);
      this._hintTimer = setTimeout(() => this.hint.classList.remove('show'), 5200);
    }
  }

  reset() {
    this.stickId = null;
    this.lookId = null;
    this.input.touch.moveX = 0;
    this.input.touch.moveY = 0;
    this.input.touch.fire = false;
    this.input.touch.boost = false;
    if (this.stick) this.stick.classList.remove('on');
    this.fireBtn?.classList.remove('active');
    this.boostBtn?.classList.remove('active');
  }

  _bindCanvas() {
    this.canvas.addEventListener(
      'pointerdown',
      (e) => {
        if (!this.enabled || !this.input.enabled) return;
        if (e.pointerType === 'mouse') return;
        e.preventDefault();
        const rect = this.canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        this.lastTouchAt = performance.now();
        if (this.stickId === null && x < rect.width * 0.48 && y > rect.height * 0.5) {
          this._startStick(e);
        } else if (this.lookId === null) {
          this.lookId = e.pointerId;
          this.lookLast.x = e.clientX;
          this.lookLast.y = e.clientY;
        }
      },
      { passive: false }
    );

    window.addEventListener('pointermove', (e) => this._onMove(e), { passive: false });
    window.addEventListener('pointerup', (e) => this._onUp(e));
    window.addEventListener('pointercancel', (e) => this._onUp(e));
  }

  _startStick(e) {
    this.stickId = e.pointerId;
    this.stickCenter.x = e.clientX;
    this.stickCenter.y = e.clientY;
    if (this.stick) {
      this.stick.style.left = `${e.clientX}px`;
      this.stick.style.top = `${e.clientY}px`;
      this.stick.classList.add('on');
      this._setKnob(0, 0);
    }
    this.input.touch.moveX = 0;
    this.input.touch.moveY = 0;
  }

  _onMove(e) {
    if (!this.enabled || !this.input.enabled) return;
    if (e.pointerId === this.stickId) {
      e.preventDefault?.();
      let dx = e.clientX - this.stickCenter.x;
      let dy = e.clientY - this.stickCenter.y;
      const len = Math.hypot(dx, dy);
      if (len > this.radius) {
        dx *= this.radius / len;
        dy *= this.radius / len;
      }
      this._setKnob(dx, dy);
      let mx = dx / this.radius;
      let my = -dy / this.radius;
      // dead zone
      const dead = 0.1;
      if (Math.abs(mx) < dead) mx = 0;
      if (Math.abs(my) < dead) my = 0;
      this.input.touch.moveX = mx;
      this.input.touch.moveY = my;
    } else if (e.pointerId === this.lookId) {
      const dx = e.clientX - this.lookLast.x;
      const dy = e.clientY - this.lookLast.y;
      this.lookLast.x = e.clientX;
      this.lookLast.y = e.clientY;
      this.input.lookX += dx;
      this.input.lookY += dy;
    }
  }

  _onUp(e) {
    if (e.pointerId === this.stickId) {
      this.stickId = null;
      this.input.touch.moveX = 0;
      this.input.touch.moveY = 0;
      if (this.stick) this.stick.classList.remove('on');
      this._setKnob(0, 0);
    }
    if (e.pointerId === this.lookId) {
      this.lookId = null;
    }
  }

  _setKnob(dx, dy) {
    if (this.knob) this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  _bindButtons() {
    const bind = (el, key) => {
      if (!el) return;
      const down = (e) => {
        if (!this.enabled || !this.input.enabled) return;
        e.preventDefault();
        e.stopPropagation();
        this.input.touch[key] = true;
        el.classList.add('active');
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          /* synthetic events */
        }
        this.game.audio.init();
      };
      const up = (e) => {
        e.preventDefault?.();
        e.stopPropagation();
        this.input.touch[key] = false;
        el.classList.remove('active');
      };
      el.addEventListener('pointerdown', down, { passive: false });
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('pointerleave', up);
      el.addEventListener('contextmenu', (e) => e.preventDefault());
      // iOS Safari: block double-tap zoom / text selection
      el.addEventListener('touchend', (e) => e.preventDefault(), { passive: false });
    };
    bind(this.fireBtn, 'fire');
    bind(this.boostBtn, 'boost');
    if (this.autoBtn) {
      this.autoBtn.addEventListener('pointerdown', (e) => {
        if (!this.enabled || !this.input.enabled) return;
        e.preventDefault();
        e.stopPropagation();
        this.game.toggleAutoFire();
        this.game.audio.init();
      });
      this.autoBtn.addEventListener('touchend', (e) => e.preventDefault(), { passive: false });
      this.autoBtn.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    if (this.forwardBtn) {
      this.forwardBtn.addEventListener('pointerdown', (e) => {
        if (!this.enabled || !this.input.enabled) return;
        e.preventDefault();
        e.stopPropagation();
        this.game.toggleAutoForward();
        this.game.audio.init();
      });
      this.forwardBtn.addEventListener('touchend', (e) => e.preventDefault(), { passive: false });
      this.forwardBtn.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }
}
