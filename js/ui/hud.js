// DOM heads-up display: vitals, wave, score, boss bar, toasts, kill feed.
import { fmt, fmtTime, clamp, radarLocalBasis } from '../core/mathx.js';
import { CONFIG } from '../config.js';

export class HUD {
  constructor(game) {
    this.game = game;
    this.root = document.getElementById('hud');
    const $ = (id) => document.getElementById(id);
    this.el = {
      hullFill: $('hull-fill'),
      hullNum: $('hull-num'),
      shieldFill: $('shield-fill'),
      shieldNum: $('shield-num'),
      boostFill: $('boost-fill'),
      level: $('level-num'),
      xpFill: $('xp-fill'),
      xpText: $('xp-text'),
      score: $('score-num'),
      wave: $('wave-num'),
      waveTimer: $('wave-timer'),
      kills: $('kill-num'),
      threats: $('threat-num'),
      threatWrap: $('threat-wrap'),
      reticle: $('reticle'),
      lock: $('lock-bracket'),
      speed: $('speed-num'),
      combo: $('combo'),
      comboNum: $('combo-num'),
      toasts: $('toasts'),
      feed: $('killfeed'),
      boss: $('boss'),
      bossName: $('boss-name'),
      bossFill: $('boss-fill'),
      bossHp: $('boss-hp'),
      warning: $('warning'),
      warningText: $('warning-text'),
      vignette: $('vignette'),
      dmgDir: $('dmg-dir'),
      radarPanel: $('radar-panel'),
      radarCount: $('radar-count'),
      radarRange: $('radar-range'),
      hitmarker: $('hitmarker'),
      paused: $('paused-hint'),
      hint: $('hint-line'),
      autoBtn: $('btn-auto'),
      forwardBtn: $('btn-forward'),
      viewBtn: $('btn-view'),
    };
    this.cache = {};
    this.vignette = 0;
    this.damageFlashT = 0;
    this.warningTimer = 0;
    this.feed = [];
    this.time = 0;
    this.lastHitMarker = 0;
    this._radarRectDirty = true;
    this.radarRect = null;
    window.addEventListener('resize', () => (this._radarRectDirty = true));
    if (this.el.radarRange) this.el.radarRange.textContent = `${CONFIG.radarRange}m`;
    this.el.autoBtn?.addEventListener('click', () => this.game.toggleAutoFire());
    this.el.forwardBtn?.addEventListener('click', () => this.game.toggleAutoForward());
    this.el.viewBtn?.addEventListener('click', () => this.game.toggleView());
  }

  setAutoFire(on) {
    const btn = this.el.autoBtn;
    if (btn) {
      btn.classList.toggle('active', !!on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  setAutoForward(on) {
    const btn = this.el.forwardBtn;
    if (btn) {
      btn.classList.toggle('active', !!on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  setThirdPerson(on) {
    const btn = this.el.viewBtn;
    if (btn) {
      btn.classList.toggle('active', !!on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  show() {
    this.root.classList.remove('hidden');
    document.body.classList.add('in-game');
  }

  hide() {
    this.root.classList.add('hidden');
    document.body.classList.remove('in-game');
  }

  getRadarRect() {
    if (this._radarRectDirty || !this.radarRect) {
      const r = this.el.radarPanel.getBoundingClientRect();
      this.radarRect = { left: r.left, top: r.top, width: r.width, height: r.height, bottom: r.bottom };
      this._radarRectDirty = false;
    }
    return this.radarRect;
  }

  update(dt, game) {
    this.time += dt;
    const p = game.player;
    const d = game.director;
    const c = this.cache;

    const hullPct = clamp((p.hull / p.stats.maxHull) * 100, 0, 100);
    const shieldPct = clamp((p.shield / p.stats.maxShield) * 100, 0, 100);
    const key = `${hullPct | 0}/${shieldPct | 0}`;
    if (key !== c.vitals) {
      c.vitals = key;
      this.el.hullFill.style.width = `${hullPct}%`;
      this.el.shieldFill.style.width = `${shieldPct}%`;
      this.el.hullNum.textContent = `${Math.ceil(p.hull)}`;
      this.el.shieldNum.textContent = `${Math.ceil(p.shield)}`;
      this.el.hullFill.classList.toggle('critical', hullPct < 30);
      this.el.shieldFill.classList.toggle('critical', shieldPct < 20);
    }

    const boostPct = (p.boost / p.base.boostMax) * 100;
    if (Math.abs((c.boost || 0) - boostPct) > 0.8) {
      c.boost = boostPct;
      this.el.boostFill.style.width = `${boostPct}%`;
      this.el.boostFill.classList.toggle('low', boostPct < 22);
    }

    if (c.level !== p.level) {
      c.level = p.level;
      this.el.level.textContent = p.level;
    }
    const xpPct = clamp((p.xp / p.xpNeed) * 100, 0, 100);
    if (Math.abs((c.xp || 0) - xpPct) > 0.6) {
      c.xp = xpPct;
      this.el.xpFill.style.width = `${xpPct}%`;
    }
    const xpKey = `${Math.floor(p.xp)}/${p.xpNeed}`;
    if (c.xpKey !== xpKey) {
      c.xpKey = xpKey;
      this.el.xpText.textContent = xpKey;
    }

    if (c.score !== game.score) {
      c.score = game.score;
      this.el.score.textContent = fmt(game.score);
    }
    if (c.wave !== d.wave) {
      c.wave = d.wave;
      this.el.wave.textContent = String(d.wave).padStart(2, '0');
      this.el.wave.parentElement.classList.toggle('boss-wave', d.isBossWave);
    }
    const left = Math.ceil(d.timeLeft);
    if (c.left !== left) {
      c.left = left;
      this.el.waveTimer.textContent = fmtTime(left);
    }
    if (c.kills !== game.kills) {
      c.kills = game.kills;
      this.el.kills.textContent = fmt(game.kills);
    }
    const threat = game.enemies.count;
    if (c.threat !== threat) {
      c.threat = threat;
      this.el.threats.textContent = String(threat);
      this.el.radarCount.textContent = String(threat);
      this.el.threatWrap.classList.toggle('high', threat > 45);
    }

    if (c.speed !== Math.round(p.vel.length())) {
      c.speed = Math.round(p.vel.length());
      this.el.speed.textContent = String(c.speed).padStart(3, '0');
    }

    const comboT = game.comboTime > 0 ? game.comboTime.toFixed(1) : '';
    if (this.el.combo.classList.contains('hidden') !== !(game.combo > 1)) {
      this.el.combo.classList.toggle('hidden', !(game.combo > 1));
    }
    if (game.combo > 1 && c.combo !== game.combo) {
      c.combo = game.combo;
      this.el.comboNum.textContent = `×${game.combo.toFixed(1)}`;
    }
    if (comboT && c.comboT !== comboT) {
      c.comboT = comboT;
      this.el.combo.style.setProperty('--combo-t', `${(game.comboTime / 2.6) * 100}%`);
    }

    // reticle lock
    const target = this._aimTarget(game);
    const locked = !!target;
    if (c.locked !== locked) {
      c.locked = locked;
      this.el.reticle.classList.toggle('locked', locked);
      this.el.lock.classList.toggle('hidden', !locked);
    }
    if (target && c.targetDist !== Math.round(target.pos.distanceTo(p.pos))) {
      c.targetDist = Math.round(target.pos.distanceTo(p.pos));
      this.el.lock.textContent = `${c.targetDist}m`;
    }

    // damage vignette
    this.vignette = Math.max(0, this.vignette - dt * 1.8);
    this.vignette = Math.max(this.vignette, p.hitFlash * 0.65);
    this.el.vignette.style.opacity = this.vignette.toFixed(2);
    if (this.warningTimer > 0) {
      this.warningTimer -= dt;
      if (this.warningTimer <= 0) this.el.warning.classList.add('hidden');
    }
    if (p.hull / p.stats.maxHull < 0.28) {
      this.el.vignette.classList.add('low-hull');
    } else this.el.vignette.classList.remove('low-hull');

    // evict old feed entries
    while (this.feed.length && this.time - this.feed[0].t > 4) {
      const f = this.feed.shift();
      f.el.remove();
    }
    this.el.hint.classList.toggle('hidden', game.elapsed > 26 || game.kills > 12);
  }

  _aimTarget(game) {
    const p = game.player;
    let best = null;
    let bestDot = 0.9965;
    const v = this._aimTmp || (this._aimTmp = new (p.forward.constructor)());
    for (const e of game.enemies.list) {
      if (!e.alive) continue;
      const d = e.pos.distanceTo(p.pos);
      if (d > 700) continue;
      v.copy(e.pos).sub(p.pos).normalize();
      const dot = v.dot(p.forward);
      if (dot > bestDot) {
        bestDot = dot;
        best = e;
      }
    }
    return best;
  }

  kick() {
    this.el.reticle.classList.remove('kick');
    void this.el.reticle.offsetWidth;
    this.el.reticle.classList.add('kick');
  }

  hitmarker(crit) {
    const now = performance.now();
    if (now - this.lastHitMarker < 40) return;
    this.lastHitMarker = now;
    const h = this.el.hitmarker;
    h.classList.remove('show', 'crit');
    void h.offsetWidth;
    h.classList.add('show');
    if (crit) h.classList.add('crit');
  }

  damage(amount, sourcePos) {
    this.vignette = Math.min(1, this.vignette + 0.35 + amount * 0.012);
    if (sourcePos) {
      const p = this.game.player;
      const l = radarLocalBasis(p.pos.x, p.pos.y, p.pos.z, p.right, p.up, p.forward, sourcePos.x, sourcePos.y, sourcePos.z);
      const angle = Math.atan2(l.x, l.z);
      this.el.dmgDir.style.transform = `rotate(${angle}rad)`;
      this.el.dmgDir.classList.remove('show');
      void this.el.dmgDir.offsetWidth;
      this.el.dmgDir.classList.add('show');
    }
  }

  toast(text, dur = 2.2) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = text;
    this.el.toasts.appendChild(el);
    requestAnimationFrame(() => el.classList.add('in'));
    setTimeout(() => {
      el.classList.remove('in');
      setTimeout(() => el.remove(), 320);
    }, dur * 1000);
  }

  warning(text, dur = 2.6) {
    this.el.warningText.textContent = text;
    this.el.warning.classList.remove('hidden');
    this.warningTimer = dur;
  }

  addKill(enemy) {
    const el = document.createElement('div');
    el.className = 'feed-item' + (enemy.elite ? ' elite' : '') + (enemy.type === 'dreadnought' ? ' boss' : '');
    el.innerHTML = `<span class="dot" style="background:${enemy.def.accent}"></span>
      <span class="name">${enemy.def.name}</span><span class="tag">+${Math.round(enemy.def.score * (enemy.elite ? 2.5 : 1))}</span>`;
    this.el.feed.appendChild(el);
    this.feed.push({ t: this.time, el });
    while (this.feed.length > 5) {
      const f = this.feed.shift();
      f.el.remove();
    }
  }

  showBoss(boss) {
    this.el.bossName.textContent = `${boss.def.en} // ${boss.def.name}`;
    this.el.boss.classList.remove('hidden');
    this.updateBoss(boss.hp, boss.maxHp);
  }

  updateBoss(hp, maxHp) {
    const pct = clamp((hp / maxHp) * 100, 0, 100);
    this.el.bossFill.style.width = `${pct}%`;
    this.el.bossHp.textContent = `${Math.max(0, Math.ceil(hp))}`;
    this.el.boss.classList.toggle('enraged', pct < 50);
  }

  hideBoss() {
    this.el.boss.classList.add('hidden');
  }

  flashBoss() {}
}
