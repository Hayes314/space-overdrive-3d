// Game orchestrator: state machine, run lifecycle, scoring, wiring.
import * as THREE from '../vendor/three.module.js';
import { CONFIG, DIFFICULTIES, COMBO } from './config.js';
import { Input } from './core/input.js';
import { AudioEngine } from './core/audio.js';
import { Environment } from './world/environment.js';
import { Effects } from './world/effects.js';
import { Player } from './world/player.js';
import { Projectiles } from './world/projectiles.js';
import { EnemyManager } from './world/enemies.js';
import { Pickups } from './world/pickups.js';
import { WaveDirector } from './systems/waves.js';
import { xpForLevel } from './systems/progression.js';
import { rollUpgrades } from './systems/upgrades.js';
import { Radar } from './ui/radar.js';
import { HUD } from './ui/hud.js';
import { Screens, loadSettings, saveSettings, loadBest, saveBest } from './ui/screens.js';
import { clamp } from './core/mathx.js';
import { isTouchDevice, resolveQuality } from './core/device.js';
import { TouchControls } from './core/touch.js';
import { GyroControls } from './core/gyro.js';
import { InfiniteField } from './world/infinite.js';

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.settings = loadSettings();
    this.mapMode = this.settings.mapMode === 'infinite' ? 'infinite' : 'finite';
    this.worldOffset = new THREE.Vector3();
    this.detectedTouch = isTouchDevice();
    this.isTouch = this._wantTouchMode();
    this.quality = resolveQuality(this.settings.quality);
    this.maxEnemies = this.quality === 'low' ? 95 : this.quality === 'medium' ? 140 : CONFIG.waves.maxEnemies;
    document.body.classList.toggle('touch', this.isTouch);
    this.state = 'menu';
    this.time = 0;
    this.menuTime = 0;
    this.elapsed = 0;
    this.score = 0;
    this.kills = 0;
    this.combo = 1;
    this.comboTime = 0;
    this.pendingLevels = 0;
    this.spawnQueue = 0;
    this.deathTimer = 0;
    this.diffId = 'normal';
    this.diff = DIFFICULTIES.normal;
    this.godMode = false;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: this.quality !== 'low',
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
    });
    this.renderer.setClearColor(0x03050c, 1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.autoClear = true;
    this.applyQuality();

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(CONFIG.fov, window.innerWidth / window.innerHeight, CONFIG.near, CONFIG.far);
    this.scene.add(this.camera);

    this.audio = new AudioEngine();
    this.audio.setVolume(this.settings.volume);
    this.audio.setMuted(this.settings.muted);
    this.input = new Input(canvas);
    this.input.setTouchMode(this.isTouch);

    this.environment = new Environment(this.scene, this.quality);
    this.effects = new Effects(this.scene, this.quality);
    this.infinite = new InfiniteField(this);
    this.environment.setMode(this.mapMode);
    this.infinite.setMode(this.mapMode === 'infinite');
    this.player = new Player(this);
    this.player.cockpit.group.visible = false;
    this.projectiles = new Projectiles(this);
    this.enemies = new EnemyManager(this);
    this.pickups = new Pickups(this);
    this.director = new WaveDirector(this.diff);
    this.radar = new Radar(this);
    this.hud = new HUD(this);
    this.touch = new TouchControls(this);
    this.gyro = new GyroControls(this);
    this.gyro.onUnavailable = () => this._gyroUnavailable();
    if (this.isTouch) this.player.cockpit.setCompact(true);
    this.screens = new Screens(this);

    this.hud.hide();
    this.screens.showMenu();
    this._bindEvents();
    this._onResize();
    this.last = performance.now();
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
    window.OD = this;
    window.THREE = THREE;
  }

  // ------------------------------------------------------------- lifecycle
  _setCursorHidden(on) {
    document.body.classList.toggle('in-game', !!on);
  }

  _saveBest() {
    if (this.score <= 0) return;
    const best = loadBest();
    if (this.score > (best[this.diff.id] || 0)) {
      best[this.diff.id] = this.score;
      saveBest(best);
      this.screens.menuBest = best;
    }
  }

  setAutoFire(on) {
    this.settings.autoFire = !!on;
    this.input.autoFire = !!on;
    saveSettings(this.settings);
    this.hud?.setAutoFire(!!on);
    this.touch?.setAutoFire(!!on);
    const box = document.getElementById('cfg-autofire');
    if (box) box.checked = !!on;
  }

  toggleAutoFire() {
    const on = !this.input.autoFire;
    this.setAutoFire(on);
    this.audio.uiClick();
    this.hud?.toast(on ? 'AUTO FIRE 開啟' : 'AUTO FIRE 關閉', 1.2);
  }

  setAutoForward(on) {
    this.settings.autoForward = !!on;
    this.input.autoForward = !!on;
    saveSettings(this.settings);
    this.hud?.setAutoForward(!!on);
    this.touch?.setAutoForward(!!on);
    const box = document.getElementById('cfg-autoforward');
    if (box) box.checked = !!on;
  }

  toggleAutoForward() {
    const on = !this.input.autoForward;
    this.setAutoForward(on);
    this.audio.uiClick();
    this.hud?.toast(on ? 'AUTO FORWARD 開啟' : 'AUTO FORWARD 關閉', 1.2);
  }

  _wantTouchMode() {
    const mode = this.settings.controlMode || 'auto';
    if (mode === 'touch') return true;
    if (mode === 'mouse') return false;
    return this.detectedTouch;
  }

  applyControlMode() {
    const wantTouch = this._wantTouchMode();
    const changed = wantTouch !== this.isTouch;
    this.isTouch = wantTouch;
    document.body.classList.toggle('touch', wantTouch);
    this.input.setTouchMode(wantTouch);
    this.touch.setEnabled(this.state === 'playing' && wantTouch);
    this._updateCockpitVisibility();
    if (changed && this.state === 'playing' && !wantTouch) this.input.requestLock();
  }

  setControlMode(mode) {
    this.settings.controlMode = mode === 'mouse' || mode === 'touch' ? mode : 'auto';
    saveSettings(this.settings);
    this.applyControlMode();
    this.audio.uiClick();
    this.hud?.toast(this.settings.controlMode === 'mouse' ? '滑鼠鍵盤模式' : this.settings.controlMode === 'touch' ? '觸控模式' : '自動操作模式', 1.4);
  }

  async setGyro(on) {
    const box = document.getElementById('cfg-gyro');
    if (!on) {
      this.gyro.disable();
      this.settings.gyro = false;
      saveSettings(this.settings);
      if (box) box.checked = false;
      this.hud?.toast('陀螺儀已關閉', 1.2);
      return;
    }
    const ok = await this.gyro.enable();
    if (!ok) {
      this._gyroUnavailable('無法啟用陀螺儀（需要裝置支援與動作感應權限）');
      return;
    }
    this.settings.gyro = true;
    saveSettings(this.settings);
    if (box) box.checked = true;
    if (this.state !== 'playing') this.gyro.setActive(false);
    this.audio.uiClick();
    this.hud?.toast('陀螺儀已開啟', 1.4);
  }

  resetView() {
    this.player.orientation.identity();
    this.player.roll = 0;
    this.player.lookResidual.set(0, 0);
    this.player.lookIdle = 0;
    this.player._updateBasis();
    this.player.syncCamera();
    this.gyro.clear();
    this.audio.uiClick();
    this.hud?.toast('視角已重置', 1.2);
  }

  _gyroUnavailable(msg = '此裝置沒有陀螺儀') {
    this.gyro.disable();
    this.settings.gyro = false;
    saveSettings(this.settings);
    const box = document.getElementById('cfg-gyro');
    if (box) box.checked = false;
    this.hud?.toast(msg, 2.4);
  }

  setThirdPerson(on) {
    this.settings.thirdPerson = !!on;
    saveSettings(this.settings);
    this.player.setThirdPerson(!!on);
    this._updateCockpitVisibility();
    this.hud?.setThirdPerson(!!on);
    const box = document.getElementById('cfg-thirdperson');
    if (box) box.checked = !!on;
  }

  toggleView() {
    const on = !this.player.thirdPerson;
    this.setThirdPerson(on);
    this.audio.uiClick();
    this.hud?.toast(on ? '第三人稱視角' : '第一人稱視角', 1.2);
  }

  start(diffId = 'normal', run = null) {
    this.audio.init();
    this.diffId = diffId;
    this.diff = DIFFICULTIES[diffId] || DIFFICULTIES.normal;
    this.screens.diffId = diffId;
    this.score = 0;
    this.kills = 0;
    this.combo = 1;
    this.comboTime = 0;
    this.elapsed = 0;
    this.pendingLevels = 0;
    this.spawnQueue = 0;
    this.deathTimer = 0;
    this.godMode = false;
    this.enemies.clear();
    this.projectiles.clear();
    this.pickups.clear();
    this.director = new WaveDirector(this.diff);
    this.player.reset();
    const snapshot = run && typeof run === 'object' ? run : null;
    this.mapMode = snapshot && (snapshot.mapMode === 'infinite' || snapshot.mapMode === 'finite')
      ? snapshot.mapMode
      : this.settings.mapMode === 'infinite'
        ? 'infinite'
        : 'finite';
    this.worldOffset.set(0, 0, 0);
    if (snapshot) this._applyRunSnapshot(snapshot);
    if (this.settings.mapMode !== this.mapMode) {
      this.settings.mapMode = this.mapMode;
      saveSettings(this.settings);
    }
    this.environment.setMode(this.mapMode);
    this.infinite.setMode(this.mapMode === 'infinite');
    this.infinite.clear();
    if (this.mapMode === 'infinite') this.infinite.warm(this.player.pos, this.worldOffset);
    this.player.setThirdPerson(!!this.settings.thirdPerson);
    if (!snapshot) this.player.xpNeed = xpForLevel(1);
    this.hud.show();
    this.hud.hideBoss();
    this.hud.warningTimer = 0;
    this.hud.el.warning.classList.add('hidden');
    this.screens.hideAll();
    this.state = 'playing';
    this._updateCockpitVisibility();
    this.hud.setThirdPerson(!!this.player.thirdPerson);
    this._setCursorHidden(true);
    if (this.settings.gyro && !this.gyro.enabled) {
      this.gyro.enable().then((ok) => {
        if (!ok) this._gyroUnavailable('無法啟用陀螺儀（需要裝置支援與動作感應權限）');
        else if (this.state === 'playing') this.gyro.setActive(true);
      });
    } else {
      this.gyro.setActive(true);
    }
    this.touch.setEnabled(this.isTouch);
    this.input.setEnabled(true);
    this.input.autoFire = !!this.settings.autoFire;
    this.hud.setAutoFire(this.input.autoFire);
    this.touch.setAutoFire(this.input.autoFire);
    this.input.autoForward = !!this.settings.autoForward;
    this.hud.setAutoForward(this.input.autoForward);
    this.touch.setAutoForward(this.input.autoForward);
    this.input.requestLock();
    this.hud.el.hint.textContent = this.isTouch
      ? '左側拖曳移動 · 右側拖曳轉向 · FWD 自動向前 · FIRE 開火'
      : '滑鼠轉向 · WASD 機動 · 左鍵／T 自動開火 · G 自動向前 · Shift 超頻 · Esc 暫停';
    this.hud.toast(
      snapshot ? `存檔已載入 · WAVE ${String(this.director.wave).padStart(2, '0')}` : 'WAVE 01 · 出擊',
      2.4
    );
    if (!this.isTouch) {
      this.hud.toast('滑鼠轉向 · WASD 機動 · 左鍵開火 · T 自動開火 · G 自動向前', 4.2);
    }
    if (this.mapMode === 'infinite' && !snapshot) {
      this.hud.toast('無限地圖 · 無邊界空域', 2.6);
    }
    this.environment.update(0.016, this.player.pos, 0);
    this.player.syncCamera();
    if (this.settings.gyro) {
      if (this.gyro.enabled) this.gyro.setActive(true);
      else this.gyro.enable().then((ok) => {
        if (!ok) this._gyroUnavailable('無法啟用陀螺儀（需要裝置支援與動作感應權限）');
        else if (this.state === 'playing') this.gyro.setActive(true);
      });
    }
  }

  setMapMode(mode) {
    this.mapMode = mode === 'infinite' ? 'infinite' : 'finite';
    this.settings.mapMode = this.mapMode;
    saveSettings(this.settings);
    if (this.state === 'menu') this._applyMapMode();
    this.audio.uiClick();
  }

  _applyMapMode() {
    const infinite = this.mapMode === 'infinite';
    this.environment.setMode(this.mapMode);
    this.infinite.setMode(infinite);
    if (!infinite) {
      this.worldOffset.set(0, 0, 0);
      this.infinite.clear();
    }
  }

  _rebaseIfNeeded() {
    if (this.mapMode !== 'infinite') return;
    const limit = 16000;
    if (this.player.pos.lengthSq() < limit * limit) return;
    const shift = this.player.pos.clone();
    this.worldOffset.add(shift);
    this.player.pos.set(0, 0, 0);
    for (const e of this.enemies.list) e.pos.sub(shift);
    for (const b of this.projectiles.activePlayer) {
      b.pos.sub(shift);
      b.prev.sub(shift);
    }
    for (const b of this.projectiles.activeEnemy) {
      b.pos.sub(shift);
      b.prev.sub(shift);
    }
    for (const p of this.pickups.list) p.pos.sub(shift);
    this.effects.clear();
    this.infinite.rebase(shift);
    this.player.syncCamera();
  }

  // -------------------------------------------------------------- save/load
  snapshotRun() {
    if (!this.player || !this.director) return null;
    return {
      diff: this.diffId,
      mapMode: this.mapMode,
      worldOffset: [this.worldOffset.x, this.worldOffset.y, this.worldOffset.z],
      score: this.score,
      kills: this.kills,
      elapsed: this.elapsed,
      combo: this.combo,
      comboTime: this.comboTime,
      spawnQueue: this.spawnQueue,
      wave: this.director.wave,
      waveTime: this.director.waveTime,
      spawnTimer: this.director.spawnTimer,
      totalSpawned: this.director.totalSpawned,
      player: this.player.snapshotRun(),
    };
  }

  _applyRunSnapshot(run) {
    const num = (v, fallback) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
    this.score = Math.max(0, num(run.score, 0));
    this.kills = Math.max(0, Math.floor(num(run.kills, 0)));
    this.elapsed = Math.max(0, num(run.elapsed, 0));
    this.combo = Math.max(1, num(run.combo, 1));
    this.comboTime = Math.max(0, num(run.comboTime, 0));
    this.spawnQueue = Math.max(0, Math.floor(num(run.spawnQueue, 0)));
    this.pendingLevels = 0;
    this.director.wave = Math.max(1, Math.floor(num(run.wave, 1)));
    this.director.waveTime = Math.max(0, Math.min(this.director.waveDuration, num(run.waveTime, 0)));
    this.director.spawnTimer = Math.max(0.2, num(run.spawnTimer, 1.4));
    this.director.totalSpawned = Math.max(0, Math.floor(num(run.totalSpawned, 0)));
    if (Array.isArray(run.worldOffset) && run.worldOffset.length >= 3 && run.worldOffset.slice(0, 3).every(Number.isFinite)) {
      this.worldOffset.fromArray(run.worldOffset, 0);
    } else {
      this.worldOffset.set(0, 0, 0);
    }
    // Enemies/projectiles are intentionally not serialized; recreate the boss
    // for a boss wave when it resumes.
    this.director.bossSpawned = false;
    this.player.restoreRun(run.player);
  }

  startFromSave(run) {
    if (!run || typeof run !== 'object') return false;
    const diffId = DIFFICULTIES[run.diff] ? run.diff : 'normal';
    if (run.mapMode === 'infinite' || run.mapMode === 'finite') {
      this.settings.mapMode = run.mapMode;
      saveSettings(this.settings);
    }
    this.start(diffId, run);
    return true;
  }

  applyImportedSettings() {
    const s = this.settings;
    this.audio.setVolume(s.volume);
    this.audio.setMuted(s.muted);
    this.applyQuality();
    this.setAutoFire(!!s.autoFire);
    this.setAutoForward(!!s.autoForward);
    this.setControlMode(s.controlMode);
    this.setThirdPerson(!!s.thirdPerson);
    if (this.state === 'menu' && this.mapMode !== (s.mapMode === 'infinite' ? 'infinite' : 'finite')) {
      this.mapMode = s.mapMode === 'infinite' ? 'infinite' : 'finite';
      this._applyMapMode();
    }
    if (!s.gyro) {
      if (this.gyro.enabled) this.gyro.disable();
    } else if (this.gyro.enabled) {
      this.gyro.setActive(this.state === 'playing');
    }
    this.gyro.clear();
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this._setCursorHidden(false);
    this.gyro.setActive(false);
    this.touch.setEnabled(false);
    this.input.setEnabled(false);
    this.input.releaseLock();
    this.audio.stopEngine();
    this.screens.showPause();
    this.hud.el.hint.classList.add('hidden');
  }

  resume() {
    if (this.state !== 'paused') return;
    this.screens.hideAll();
    this.state = 'playing';
    this._updateCockpitVisibility();
    this.hud.setThirdPerson(!!this.player.thirdPerson);
    this._setCursorHidden(true);
    if (this.settings.gyro && !this.gyro.enabled) {
      this.gyro.enable().then((ok) => {
        if (!ok) this._gyroUnavailable('無法啟用陀螺儀（需要裝置支援與動作感應權限）');
        else if (this.state === 'playing') this.gyro.setActive(true);
      });
    } else {
      this.gyro.setActive(true);
    }
    this.touch.setEnabled(this.isTouch);
    this.input.setEnabled(true);
    this.input.autoFire = !!this.settings.autoFire;
    this.hud.setAutoFire(this.input.autoFire);
    this.touch.setAutoFire(this.input.autoFire);
    this.input.autoForward = !!this.settings.autoForward;
    this.hud.setAutoForward(this.input.autoForward);
    this.touch.setAutoForward(this.input.autoForward);
    this.input.requestLock();
    this.hud.el.hint.classList.remove('hidden');
  }

  quitToMenu() {
    this._saveBest();
    this.state = 'menu';
    this._setCursorHidden(false);
    this.screens.hideAll();
    this.screens.showMenu();
    this.hud.hide();
    this.gyro.setActive(false);
    this.touch.setEnabled(false);
    this.input.setEnabled(false);
    this.input.releaseLock();
    this.audio.stopEngine();
    this.enemies.clear();
    this.projectiles.clear();
    this.pickups.clear();
    this.hud.hideBoss();
    this.player.cockpit.group.visible = false;
    this.player.ship.visible = false;
    this.player.alive = false;
    this.menuTime = 0;
    this.worldOffset.set(0, 0, 0);
    this.player.pos.set(0, 0, 0);
    this.player.vel.set(0, 0, 0);
    if (this.mapMode === 'infinite') this.infinite.clear();
  }

  onPlayerDeath() {
    if (this.state !== 'playing') return;
    this.state = 'dying';
    this._setCursorHidden(false);
    this.deathTimer = 1.5;
    this.gyro.setActive(false);
    this.touch.setEnabled(false);
    this.input.setEnabled(false);
    this.input.releaseLock();
    this.audio.explode(true, 0);
    this.audio.stopEngine();
    this.effects.explosion(this.player.pos, 0x66e0ff, 3.2, this.camera);
    this.hud.warning('核心癱瘓 // CORE OFFLINE', 2.4);
    this.hud.el.hint.classList.add('hidden');
  }

  _finishDeath() {
    this.state = 'dead';
    this.player.ship.visible = false;
    this.player.cockpit.group.visible = false;
    const best = loadBest();
    const prev = best[this.diff.id] || 0;
    const isBest = this.score > prev;
    if (isBest) {
      best[this.diff.id] = this.score;
      saveBest(best);
      this.screens.menuBest = best;
    }
    this.screens.showGameOver(
      {
        score: this.score,
        kills: this.kills,
        wave: this.director.wave,
        time: this.elapsed,
        best: Math.max(prev, this.score),
        diff: this.diff.id,
      },
      isBest
    );
    this.hud.hide();
  }

  addXp(amount) {
    const p = this.player;
    p.xp += amount;
    while (p.xp >= p.xpNeed) {
      p.xp -= p.xpNeed;
      p.level += 1;
      p.xpNeed = xpForLevel(p.level);
      this.pendingLevels += 1;
      this.hud.toast(`▲ 等級提升 LV ${p.level}`, 1.3);
    }
    if (this.pendingLevels > 0 && this.state === 'playing') this.openLevelUp();
  }

  openLevelUp() {
    if (this.state !== 'playing' && this.state !== 'levelup') return;
    this.pendingLevels = Math.max(0, this.pendingLevels - 1);
    this.state = 'levelup';
    this._setCursorHidden(false);
    this.gyro.setActive(false);
    this.touch.setEnabled(false);
    this.input.setEnabled(false);
    this.input.releaseLock();
    this.currentChoices = rollUpgrades(this.player.owned, Math.random, 3);
    this.screens.showLevelUp(this.currentChoices, (id) => this.chooseUpgrade(id));
  }

  chooseUpgrade(id) {
    const def = this.currentChoices?.find((u) => u.id === id);
    if (!def) return;
    this.player.applyUpgrade(def);
    this.hud.toast(`${def.icon} ${def.name}`, 1.6);
    this.screens.hideLevelUp();
    this.currentChoices = null;
    if (this.pendingLevels > 0) {
      this.openLevelUp();
    } else {
      this.state = 'playing';
      this.screens.hideAll();
      this._setCursorHidden(true);
      this.gyro.setActive(true);
      this.touch.setEnabled(this.isTouch);
      this.input.setEnabled(true);
      this.input.requestLock();
    }
  }

  registerKill(enemy) {
    this.kills += 1;
    this.comboTime = COMBO.window;
    this.combo = Math.min(COMBO.max, (this.combo > 1 ? this.combo : 1) + COMBO.step);
    const base = enemy.def.score * (enemy.elite ? 2.5 : 1);
    this.score += Math.round(base * this.diff.score * this.combo);
    this.hud.addKill(enemy);
  }

  damageEnemy(enemy, amount, opts = {}) {
    if (!enemy.alive) return;
    enemy.hurt(amount);
    this.hud.hitmarker(!!opts.crit);
    if (opts.source !== 'blade') this.audio.hit();
  }

  onBossKilled(boss) {
    const bonus = Math.round(3000 * this.diff.score);
    this.score += bonus;
    this.hud.toast(`★ 旗艦擊破 +${bonus} ★`, 3);
    this.hud.warning('DREADNOUGHT DESTROYED', 2.4);
    for (let i = 0; i < 5; i++) {
      const off = new THREE.Vector3(
        (Math.random() - 0.5) * 50,
        (Math.random() - 0.5) * 30,
        (Math.random() - 0.5) * 50
      );
      this.effects.explosion(boss.pos.clone().add(off), 0xffcf66, 1.6, this.camera);
    }
    this.effects.shock(boss.pos, 0xffd166, 20, 260, 1.4);
  }

  // ------------------------------------------------------------- events
  _bindEvents() {
    this.input.onFirstInteract = () => this.audio.init();
    this.input.onLockChange = (locked) => {
      if (!locked && this.state === 'playing') this.pause();
    };
    window.addEventListener('resize', () => this._onResize());
    window.addEventListener('orientationchange', () => setTimeout(() => this._onResize(), 260));
    window.visualViewport?.addEventListener('resize', () => this._onResize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.pause();
    });
    window.addEventListener('keydown', (e) => {
      const modal = document.querySelector('.modal:not(.hidden)');
      if (modal) {
        if (e.code === 'Escape') {
          e.preventDefault();
          this.screens?.closeModals();
        }
        return;
      }
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Escape') {
        if (this.state === 'paused') this.resume();
        else if (this.state === 'playing') this.pause();
      } else if (e.code === 'KeyP' && this.state === 'playing') {
        this.pause();
      } else if (e.code === 'KeyT' && (this.state === 'playing' || this.state === 'paused')) {
        this.toggleAutoFire();
      } else if (e.code === 'KeyG' && (this.state === 'playing' || this.state === 'paused')) {
        this.toggleAutoForward();
      } else if (e.code === 'KeyV' && (this.state === 'playing' || this.state === 'paused')) {
        this.toggleView();
      }
    });
    this.canvas.addEventListener('mousedown', () => {
      if (this.state === 'playing' && !this.input.locked) this.input.requestLock();
    });
  }

  _updateCockpitVisibility() {
    const phoneish = Math.min(window.innerWidth, window.innerHeight) < 500 || this.camera.aspect > 1.95;
    const base = this.state !== 'menu' && this.state !== 'dead';
    const cockpitAllowed = !(this.isTouch && (this.camera.aspect < 0.95 || phoneish));
    this.player.cockpit.group.visible = base && !this.player.thirdPerson && cockpitAllowed;
    this.player.ship.visible = base && this.player.thirdPerson;
  }

  _onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.baseFov = w / h >= 1
      ? CONFIG.fov
      : Math.min(100, (2 * Math.atan(Math.tan((CONFIG.fov * Math.PI) / 360) / Math.max(0.5, w / h)) * 180) / Math.PI);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.hud._radarRectDirty = true;
    if (this.player) this._updateCockpitVisibility();
  }

  applyQuality() {
    this.quality = resolveQuality(this.settings.quality);
    const q = this.quality;
    this.maxEnemies = q === 'low' ? 95 : q === 'medium' ? 140 : CONFIG.waves.maxEnemies;
    const max = q === 'low' ? 1.25 : q === 'medium' ? 1.6 : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, max));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    if (this.hud) this.hud._radarRectDirty = true;
  }

  // ------------------------------------------------------------- loop
  _loop(now) {
    const dtRaw = (now - this.last) / 1000;
    this.last = now;
    const dt = clamp(dtRaw || 0, 0, 0.05);
    this.time += dt;

    if (this.state === 'playing') this._update(dt);
    else if (this.state === 'menu') this._updateMenu(dt);
    else if (this.state === 'dying') this._updateDying(dt);
    else if (this.state === 'levelup' || this.state === 'paused' || this.state === 'dead') {
      this.effects.update(dt, this.camera);
    }

    this._render();
    this.input.endFrame();
    requestAnimationFrame(this._loop);
  }

  _updateMenu(dt) {
    this.menuTime += dt;
    this.camera.up.set(0, 1, 0);
    const t = this.menuTime * 0.07;
    this.camera.position.set(Math.sin(t) * 95, 22 + Math.sin(t * 0.63) * 12, Math.cos(t) * 95);
    this.camera.lookAt(0, 0, 0);
    this.environment.update(dt, this.camera.position, 0);
    this.infinite.update(dt, this.player.pos, this.worldOffset);
    this.effects.update(dt, this.camera);
    this.radar.update(dt, this);
  }

  _updateDying(dt) {
    this.deathTimer -= dt;
    this.camera.rotation.z += dt * 0.5;
    this.camera.position.addScaledVector(this.player.vel, dt * 0.4);
    this.player.vel.multiplyScalar(Math.exp(-1.5 * dt));
    this.environment.update(dt, this.player.pos, 0);
    this.infinite.update(dt, this.player.pos, this.worldOffset);
    this.effects.update(dt, this.camera);
    this.enemies.update(dt, this.player);
    this.projectiles.update(dt);
    if (this.deathTimer <= 0) this._finishDeath();
  }

  _update(dt) {
    this.elapsed += dt;
    this._rebaseIfNeeded();
    if (this.comboTime > 0) {
      this.comboTime -= dt;
      if (this.comboTime <= 0) this.combo = 1;
    }

    this.infinite.update(dt, this.player.pos, this.worldOffset);
    this.player.update(dt, this.input);
    this.enemies.update(dt, this.player);
    if (this.mapMode === 'infinite') this.enemies.cullFar(this.player.pos, 2600);
    this.projectiles.update(dt);
    this.pickups.update(dt, this.player);

    const events = this.director.update(dt);
    for (const ev of events) {
      if (ev.type === 'spawn') {
        this.spawnQueue += ev.count;
      } else if (ev.type === 'wave') {
        this.hud.warning(`WAVE ${String(ev.wave).padStart(2, '0')}`, 2);
        this.hud.toast(`第 ${ev.wave} 波 · 威脅上升`, 2);
      } else if (ev.type === 'boss') {
        this.enemies.spawnBoss(ev.wave, this.player);
      }
    }

    // trickle spawns so a batch never pops in all at once
    let guard = 0;
    while (this.spawnQueue > 0 && guard < 3) {
      this.spawnQueue -= 1;
      this.enemies.spawnRandom(this.director.wave, this.player, this.player.level);
      guard++;
    }

    this.effects.update(dt, this.camera);
    this.environment.update(dt, this.player.pos, this.player.speed01);
    this.radar.update(dt, this);
    this.hud.update(dt, this);
  }

  _render() {
    const vw = this.canvas.clientWidth || window.innerWidth;
    const vh = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, vw, vh);
    this.renderer.render(this.scene, this.camera);
    if (this.state !== 'menu' && !this.hud.root.classList.contains('hidden')) {
      const rect = this.hud.getRadarRect();
      this.radar.setRect(rect);
      this.radar.render(this.renderer);
    }
  }

  /** Enemy nearest to the crosshair, for mobile aim assist. */
  aimAssistTarget() {
    const p = this.player;
    if (!this._assistTmp) this._assistTmp = new THREE.Vector3();
    const v = this._assistTmp;
    let best = null;
    let bestDot = 0.965;
    for (const e of this.enemies.list) {
      if (!e.alive) continue;
      if (e.pos.distanceToSquared(p.pos) > 760 * 760) continue;
      v.copy(e.pos).sub(p.pos).normalize();
      const dot = v.dot(p.forward);
      if (dot > bestDot) {
        bestDot = dot;
        best = e;
      }
    }
    return best;
  }

  // ------------------------------------------------------------- debug hooks
  debugSpawn(type = 'chaser', count = 1, dist = 140) {
    const dir = new THREE.Vector3(0, 0, -1);
    for (let i = 0; i < count; i++) {
      const d = dir
        .clone()
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), (i / count) * Math.PI * 2)
        .multiplyScalar(dist);
      this.enemies.spawn(type, this.player.pos.clone().add(d), {
        wave: this.director.wave,
        elite: false,
      });
    }
  }

  debugShowcase() {
    const p = this.player;
    const f = p.forward, r = p.right, u = p.up;
    const types = ['chaser', 'speeder', 'sniper', 'splitter', 'tank'];
    types.forEach((t, i) => {
      const pos = p.pos
        .clone()
        .addScaledVector(f, 150 + i * 28)
        .addScaledVector(r, (i - 2) * 42)
        .addScaledVector(u, ((i % 3) - 1) * 16);
      this.enemies.spawn(t, pos, { wave: this.director.wave });
    });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const pos = p.pos
        .clone()
        .addScaledVector(f, 90 + ((i * 37) % 120))
        .addScaledVector(r, Math.cos(a) * 55)
        .addScaledVector(u, Math.sin(a) * 38);
      this.enemies.spawn(i % 4 === 0 ? 'speeder' : 'chaser', pos, {
        wave: this.director.wave,
      });
    }
  }

  debugSpawnAround(count = 12) {
    for (let i = 0; i < count; i++) {
      const dir = new THREE.Vector3(
        Math.random() * 2 - 1,
        Math.random() * 2 - 1,
        Math.random() * 2 - 1
      ).normalize();
      this.enemies.spawn('chaser', this.player.pos.clone().addScaledVector(dir, 110 + Math.random() * 120), {
        wave: this.director.wave,
      });
    }
  }

  debugAddXp(n) {
    this.addXp(n);
  }

  setGodMode(on) {
    this.godMode = on;
  }

  saveSettingsNow() {
    saveSettings(this.settings);
  }
}
