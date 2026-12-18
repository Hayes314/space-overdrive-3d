// Menus, modal panels, level-up cards, pause and game-over screens.
import { DIFFICULTIES, ENEMY_TYPES } from '../config.js';
import { fmt, fmtTime } from '../core/mathx.js';
import { isTouchDevice } from '../core/device.js';
import { encodeSave, decodeSave } from '../systems/savecode.js';

const STORE_KEY = 'overdrive3d.settings.v1';
const BEST_KEY = 'overdrive3d.best.v1';

export function loadSettings() {
  const defaults = {
    sensitivity: 1,
    invertY: false,
    volume: 0.7,
    quality: 'auto',
    muted: false,
    aimAssist: isTouchDevice(),
    autoFire: false,
    autoForward: false,
    thirdPerson: false,
    mapMode: 'finite',
    controlMode: 'auto',
    gyro: false,
    gyroSensitivity: 1,
    gyroRoll: false,
    gyroAxisOffset: 0,
    gyroMode: 'rate',
  };
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return defaults;
  }
}

export function saveSettings(s) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(s));
  } catch {
    /* storage may be blocked */
  }
}

export function loadBest() {
  try {
    return JSON.parse(localStorage.getItem(BEST_KEY) || '{}');
  } catch {
    return {};
  }
}

export function saveBest(best) {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(best));
  } catch {
    /* ignore */
  }
}

export class Screens {
  constructor(game) {
    this.game = game;
    this.diffId = 'normal';
    this.menuBest = loadBest();
    this.$ = (id) => document.getElementById(id);

    this.screens = Array.from(document.querySelectorAll('.screen'));
    this.modals = Array.from(document.querySelectorAll('.modal'));
    this.levelUpHandler = null;

    this._bindMenu();
    this._bindModals();
    this._bindPause();
    this._bindGameOver();
    this._bindSave();
    this._renderCodex();
    this._renderBest();
    this._syncSettingsInputs();
  }

  _bindMenu() {
    document.querySelectorAll('.diff-btn:not(.mode-btn)').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.diffId = btn.dataset.diff;
        document.querySelectorAll('.diff-btn:not(.mode-btn)').forEach((b) => b.classList.toggle('active', b === btn));
        const d = DIFFICULTIES[this.diffId];
        this.$('menu-diff-desc').textContent = d.desc;
        this.$('menu-diff-desc').style.color = d.color;
        this._renderBest();
        this.game.audio.uiClick();
      });
    });
    this.$('btn-start').addEventListener('click', () => {
      this.game.audio.init();
      this.game.audio.uiClick();
      this.game.start(this.diffId);
    });
    this.$('btn-continue')?.addEventListener('click', () => {
      this.game.audio.init();
      this.game.start(this.diffId);
    });
    this.$('btn-help').addEventListener('click', () => this.openModal('modal-help'));
    this.$('btn-codex').addEventListener('click', () => this.openModal('modal-codex'));
    this.$('btn-settings').addEventListener('click', () => this.openModal('modal-settings'));
    document.querySelectorAll('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.game.setMapMode(btn.dataset.mode);
        document.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b === btn));
        this._updateModeInfo();
      });
    });
    this.$('menu-diff-desc').textContent = DIFFICULTIES.normal.desc;
  }

  _bindModals() {
    document.querySelectorAll('[data-close]').forEach((el) => {
      el.addEventListener('click', () => this.closeModals());
    });
    this.modals.forEach((m) => {
      m.addEventListener('click', (e) => {
        if (e.target === m) this.closeModals();
      });
    });
    const sens = this.$('cfg-sensitivity');
    sens.addEventListener('input', () => {
      this.game.settings.sensitivity = Number(sens.value);
      this.$('cfg-sensitivity-val').textContent = Number(sens.value).toFixed(2);
      saveSettings(this.game.settings);
    });
    this.$('cfg-invert').addEventListener('change', (e) => {
      this.game.settings.invertY = e.target.checked;
      saveSettings(this.game.settings);
    });
    const vol = this.$('cfg-volume');
    vol.addEventListener('input', () => {
      this.game.settings.volume = Number(vol.value);
      this.$('cfg-volume-val').textContent = `${Math.round(vol.value * 100)}%`;
      this.game.audio.setVolume(this.game.settings.volume);
      saveSettings(this.game.settings);
    });
    this.$('cfg-quality').addEventListener('change', (e) => {
      this.game.settings.quality = e.target.value;
      this.game.applyQuality();
      this.$('cfg-quality-note').textContent = this.game.quality === 'low'
        ? '目前：低（粒子與星空已精簡）'
        : this.game.quality === 'medium'
          ? '目前：中'
          : '目前：高（完整特效）';
      saveSettings(this.game.settings);
    });
    this.$('cfg-assist').addEventListener('change', (e) => {
      this.game.settings.aimAssist = e.target.checked;
      saveSettings(this.game.settings);
    });
    this.$('cfg-autofire').addEventListener('change', (e) => {
      this.game.setAutoFire(e.target.checked);
    });
    this.$('cfg-autoforward').addEventListener('change', (e) => {
      this.game.setAutoForward(e.target.checked);
    });
    this.$('cfg-thirdperson').addEventListener('change', (e) => {
      this.game.setThirdPerson(e.target.checked);
    });
    this.$('cfg-controlmode').addEventListener('change', (e) => {
      this.game.setControlMode(e.target.value);
    });
    this.$('cfg-gyro').addEventListener('change', (e) => {
      this.game.setGyro(e.target.checked);
    });
    const gyroSens = this.$('cfg-gyro-sens');
    gyroSens.addEventListener('input', () => {
      this.game.settings.gyroSensitivity = Number(gyroSens.value);
      this.$('cfg-gyro-sens-val').textContent = Number(gyroSens.value).toFixed(2);
      saveSettings(this.game.settings);
    });
    this.$('cfg-gyro-roll').addEventListener('change', (e) => {
      this.game.settings.gyroRoll = e.target.checked;
      saveSettings(this.game.settings);
    });
    this.$('cfg-gyro-axis').addEventListener('change', (e) => {
      this.game.settings.gyroAxisOffset = Number(e.target.value);
      this.game.gyro.clear();
      saveSettings(this.game.settings);
    });
    this.$('cfg-gyro-mode').addEventListener('change', (e) => {
      this.game.settings.gyroMode = e.target.value;
      this.game.gyro.clear();
      saveSettings(this.game.settings);
    });
    this.$('cfg-reset-view').addEventListener('click', () => {
      this.game.resetView();
    });
    this.$('cfg-mute').addEventListener('change', (e) => {
      this.game.settings.muted = e.target.checked;
      this.game.audio.setMuted(e.target.checked);
      saveSettings(this.game.settings);
    });
  }

  _syncSettingsInputs() {
    const s = this.game.settings;
    this.$('cfg-sensitivity').value = s.sensitivity;
    this.$('cfg-sensitivity-val').textContent = Number(s.sensitivity).toFixed(2);
    this.$('cfg-invert').checked = !!s.invertY;
    this.$('cfg-volume').value = s.volume;
    this.$('cfg-volume-val').textContent = `${Math.round(s.volume * 100)}%`;
    this.$('cfg-quality').value = s.quality;
    this.$('cfg-mute').checked = !!s.muted;
    this.$('cfg-assist').checked = !!s.aimAssist;
    this.$('cfg-autofire').checked = !!s.autoFire;
    this.$('cfg-autoforward').checked = !!s.autoForward;
    this.$('cfg-thirdperson').checked = !!s.thirdPerson;
    this.$('cfg-controlmode').value = s.controlMode || 'auto';
    this.$('cfg-gyro').checked = !!s.gyro;
    this.$('cfg-gyro-sens').value = s.gyroSensitivity ?? 1;
    this.$('cfg-gyro-sens-val').textContent = Number(s.gyroSensitivity ?? 1).toFixed(2);
    this.$('cfg-gyro-roll').checked = !!s.gyroRoll;
    this.$('cfg-gyro-axis').value = String(s.gyroAxisOffset ?? 0);
    this.$('cfg-gyro-mode').value = s.gyroMode || 'rate';
    const q = this.game.quality;
    this.$('cfg-quality-note').textContent = q === 'low'
      ? '目前：低（粒子與星空已精簡）'
      : q === 'medium'
        ? '目前：中'
        : '目前：高（完整特效）';
  }

  _bindPause() {
    this.$('btn-pause').addEventListener('click', () => this.game.pause());
    this.$('btn-resume').addEventListener('click', () => this.game.resume());
    this.$('btn-pause-restart').addEventListener('click', () => {
      this.hideAll();
      this.game.start(this.diffId);
    });
    this.$('btn-pause-quit').addEventListener('click', () => this.game.quitToMenu());
    this.$('btn-pause-settings').addEventListener('click', () => this.openModal('modal-settings'));
  }

  _bindGameOver() {
    this.$('btn-retry').addEventListener('click', () => {
      this.hideAll();
      this.game.start(this.diffId);
    });
    this.$('btn-go-menu').addEventListener('click', () => this.game.quitToMenu());
  }

  _syncModeButtons() {
    const mode = this.game.settings.mapMode === 'infinite' ? 'infinite' : 'finite';
    document.querySelectorAll('.mode-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.mode === mode);
    });
    this._updateModeInfo();
  }

  _updateModeInfo() {
    const el = this.$('spec-space');
    if (!el) return;
    el.textContent = this.game.settings.mapMode === 'infinite' ? '無限空域' : '1.5 km 球體';
  }

  _renderBest() {
    const b = this.menuBest[this.diffId] || 0;
    this.$('best-score').textContent = fmt(b);
    const all = Math.max(0, ...Object.values(this.menuBest));
    this.$('best-all').textContent = fmt(all);
  }

  _renderCodex() {
    const grid = this.$('codex-grid');
    const order = ['chaser', 'speeder', 'splitter', 'shard', 'sniper', 'tank', 'dreadnought', 'elite'];
    grid.innerHTML = '';
    for (const id of order) {
      const d = ENEMY_TYPES[id];
      if (!d) continue;
      const card = document.createElement('article');
      card.className = 'codex-card';
      card.style.setProperty('--c', d.accent);
      const isBoss = id === 'dreadnought';
      const stats =
        id === 'elite'
          ? '生命 ×5.5 · 傷害 ×2 · 速度 ×1.22<br>死亡時 140m 範圍爆炸'
          : isBoss
            ? `生命 ${d.hp} 起 · 多炮塔彈幕 · 召喚護衛`
            : `生命 ${d.hp} · 速度 ${d.speed} · 撞擊 ${d.ramDamage}`;
      card.innerHTML = `
        <div class="codex-icon">${id === 'dreadnought' ? '☠' : id === 'elite' ? '★' : '◆'}</div>
        <h4>${d.name} <span>${d.en}</span></h4>
        <p>${d.desc}</p>
        <div class="codex-stats">${stats}</div>`;
      grid.appendChild(card);
    }
  }

  _bindSave() {
    this.$('btn-save')?.addEventListener('click', () => this.openSaveModal(false));
    this.$('btn-pause-save')?.addEventListener('click', () => this.openSaveModal(true));
    this.$('btn-save-copy')?.addEventListener('click', () => this._copySaveCode());
    this.$('btn-save-import')?.addEventListener('click', () => this._importSaveCode());
    this.$('btn-save-clear')?.addEventListener('click', () => {
      const ta = this.$('save-code');
      if (ta) {
        ta.value = '';
        this._generatedSaveCode = '';
        ta.focus();
      }
      this._saveMessage('已清空，請貼上存檔碼後按「匯入存檔」。');
    });
    const ta = this.$('save-code');
    ta?.addEventListener('focus', () => {
      if (ta.value && ta.value === this._generatedSaveCode) ta.select();
    });
  }

  _saveMessage(text, error = false) {
    const el = this.$('save-msg');
    if (!el) return;
    el.textContent = text;
    el.classList.toggle('error', !!error);
  }

  openSaveModal(includeRun = false) {
    const data = { settings: this.game.settings, best: loadBest() };
    let hasRun = false;
    if (includeRun && this.game.state === 'paused') {
      const run = this.game.snapshotRun();
      if (run) {
        data.run = run;
        hasRun = true;
      }
    }
    const ta = this.$('save-code');
    if (ta) {
      const code = encodeSave(data);
      this._generatedSaveCode = code;
      ta.value = code;
      ta.scrollTop = 0;
    }
    if (!hasRun) {
      this._saveMessage(
        includeRun
          ? '目前沒有進行中的戰局，只匯出設定與最高分。'
          : '目前只包含設定與最高分；要保存戰局，請在暫停選單開啟存檔碼。'
      );
    } else {
      this._saveMessage(`已包含目前戰局（WAVE ${String(this.game.director.wave).padStart(2, '0')}）。`);
    }
    this.openModal('modal-save');
  }

  _legacyCopy(text) {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.cssText =
      'position:fixed;left:-9999px;top:0;opacity:0;user-select:text;-webkit-user-select:text;';
    document.body.appendChild(el);
    el.select();
    el.setSelectionRange(0, text.length);
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    el.remove();
    return ok;
  }

  async _copySaveCode() {
    const ta = this.$('save-code');
    if (!ta) return;
    const code = ta.value.trim();
    if (!code) {
      this._saveMessage('沒有存檔碼可複製', true);
      return;
    }
    // Try the synchronous legacy copy while the tap/click gesture is still
    // active, and also try the modern API (called before the first await).
    // Either path succeeding is enough; this avoids iOS losing the gesture
    // after a rejected clipboard promise and also survives a browser where
    // execCommand is a no-op.
    let legacyOk = false;
    try {
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      legacyOk = document.execCommand('copy');
    } catch {
      legacyOk = false;
    }
    let apiOk = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
        apiOk = true;
      }
    } catch {
      apiOk = false;
    }
    let ok = legacyOk || apiOk;
    if (!ok) ok = this._legacyCopy(code);
    if (ok) {
      ta.value = code;
      this._saveMessage('已複製存檔碼');
      this.game.hud?.toast('存檔碼已複製', 1.4);
    } else {
      ta.focus();
      ta.select();
      this._saveMessage('複製失敗，已全選文字；請按拷貝或長按複製', true);
    }
  }

  _sanitizeSettings(raw) {
    const defaults = loadSettings();
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const [key, def] of Object.entries(defaults)) {
      if (!Object.prototype.hasOwnProperty.call(raw, key)) continue;
      const value = raw[key];
      if (typeof def === 'boolean') {
        if (typeof value === 'boolean') out[key] = value;
      } else if (typeof def === 'number') {
        const n = Number(value);
        if (Number.isFinite(n)) out[key] = n;
      } else if (typeof def === 'string') {
        if (typeof value === 'string') out[key] = value;
      }
    }
    if ('sensitivity' in out) out.sensitivity = Math.min(2.5, Math.max(0.3, out.sensitivity));
    if ('volume' in out) out.volume = Math.min(1, Math.max(0, out.volume));
    if ('gyroSensitivity' in out) {
      out.gyroSensitivity = Math.min(2.5, Math.max(0.2, out.gyroSensitivity));
    }
    if ('quality' in out && !['auto', 'low', 'medium', 'high'].includes(out.quality)) {
      out.quality = defaults.quality;
    }
    if ('controlMode' in out && !['auto', 'mouse', 'touch'].includes(out.controlMode)) {
      out.controlMode = defaults.controlMode;
    }
    if ('mapMode' in out && !['finite', 'infinite'].includes(out.mapMode)) {
      out.mapMode = defaults.mapMode;
    }
    if ('gyroMode' in out && !['rate', 'hold'].includes(out.gyroMode)) {
      out.gyroMode = defaults.gyroMode;
    }
    if ('gyroAxisOffset' in out) {
      const axis = Number(out.gyroAxisOffset);
      out.gyroAxisOffset = [0, 90, 180, 270].includes(axis) ? axis : 0;
    }
    return out;
  }

  _sanitizeBest(raw) {
    const out = { ...loadBest() };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const id of Object.keys(DIFFICULTIES)) {
      const n = Number(raw[id]);
      if (Number.isFinite(n) && n >= 0) out[id] = Math.max(out[id] || 0, Math.floor(n));
    }
    return out;
  }

  _importSaveCode() {
    const ta = this.$('save-code');
    let data;
    try {
      data = decodeSave(ta?.value || '');
    } catch (err) {
      this._saveMessage(`匯入失敗：${err.message}`, true);
      return;
    }
    const settings = this._sanitizeSettings(data.settings);
    this.game.settings = { ...this.game.settings, ...settings };
    saveSettings(this.game.settings);
    this._syncSettingsInputs();
    this.game.applyImportedSettings();
    this._syncModeButtons();
    const best = this._sanitizeBest(data.best);
    saveBest(best);
    this.menuBest = loadBest();
    this._renderBest();
    const run =
      data.run && typeof data.run === 'object' && data.run.player && typeof data.run.player === 'object'
        ? data.run
        : null;
    if (run) {
      this.closeModals();
      if (this.game.startFromSave(run)) {
        this.game.hud?.toast('存檔已匯入 · 繼續戰鬥', 1.8);
      } else {
        this.openModal('modal-save');
        this._saveMessage('戰局資料無效', true);
      }
    } else {
      this._saveMessage('已匯入設定與最高分（此存檔沒有戰局進度）。');
      this.game.hud?.toast('存檔已匯入', 1.4);
    }
  }

  openModal(id) {
    this.closeModals();
    const m = this.$(id);
    if (m) {
      m.classList.remove('hidden');
      m.classList.add('open');
    }
  }

  closeModals() {
    this.modals.forEach((m) => {
      m.classList.add('hidden');
      m.classList.remove('open');
    });
  }

  showMenu() {
    this.hideAll();
    this.$('menu').classList.add('active');
    document.querySelectorAll('.diff-btn:not(.mode-btn)').forEach((b) => {
      b.classList.toggle('active', b.dataset.diff === this.diffId);
    });
    const d = DIFFICULTIES[this.diffId] || DIFFICULTIES.normal;
    this.$('menu-diff-desc').textContent = d.desc;
    this.$('menu-diff-desc').style.color = d.color;
    this.menuBest = loadBest();
    this._renderBest();
    this._syncSettingsInputs();
    this._syncModeButtons();
    document.body.classList.remove('in-game');
  }

  hideAll() {
    this.screens.forEach((s) => s.classList.remove('active'));
    this.closeModals();
    this.levelUpHandler = null;
    if (this._levelUpKey) {
      window.removeEventListener('keydown', this._levelUpKey);
      this._levelUpKey = null;
    }
  }

  showPause() {
    this.$('pause').classList.add('active');
    this.$('pause-stats').textContent = `WAVE ${this.game.director?.wave ?? 1} · 擊殺 ${this.game.kills}`;
  }

  showLevelUp(choices, onPick) {
    this.levelUpHandler = onPick;
    const wrap = this.$('cards');
    wrap.innerHTML = '';
    choices.forEach((u, i) => {
      const lvl = this.game.player.owned[u.id] || 0;
      const card = document.createElement('button');
      card.className = `card rarity-${u.rarity}`;
      card.innerHTML = `
        <div class="card-index">${i + 1}</div>
        <div class="card-icon">${u.icon}</div>
        <div class="card-rarity">${u.rarity === 'common' ? '常規' : u.rarity === 'rare' ? '稀有' : '史詩'}</div>
        <h3>${u.name}</h3>
        <div class="card-en">${u.en}</div>
        <p>${u.desc(lvl)}</p>
        <div class="card-foot">
          <span class="pips">${'◆'.repeat(lvl) || '—'}</span>
          <span class="card-lv">${u.id === 'repair' ? '即時' : `LV ${lvl + 1}`}</span>
        </div>`;
      card.addEventListener('click', () => {
        if (this.levelUpHandler) this.levelUpHandler(u.id);
      });
      wrap.appendChild(card);
    });
    const s = this.$('levelup');
    s.dataset.count = String(choices.length);
    s.classList.add('active');
    this.game.audio.levelUp();
    this._levelUpKey = (e) => {
      const idx = Number(e.key) - 1;
      if (idx >= 0 && idx < choices.length) {
        e.preventDefault();
        if (this.levelUpHandler) this.levelUpHandler(choices[idx].id);
      }
    };
    window.addEventListener('keydown', this._levelUpKey, { once: false });
  }

  hideLevelUp() {
    this.$('levelup').classList.remove('active');
    this.levelUpHandler = null;
    if (this._levelUpKey) window.removeEventListener('keydown', this._levelUpKey);
  }

  showGameOver(stats, isBest) {
    this.hideAll();
    this.$('go-score').textContent = fmt(stats.score);
    this.$('go-kills').textContent = fmt(stats.kills);
    this.$('go-wave').textContent = String(stats.wave).padStart(2, '0');
    this.$('go-time').textContent = fmtTime(stats.time);
    this.$('go-best').textContent = isBest ? '★ 新紀錄' : `最佳 ${fmt(stats.best)}`;
    this.$('gameover').classList.add('active');
    this.diffId = stats.diff;
  }
}
