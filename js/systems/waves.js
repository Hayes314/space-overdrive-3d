// Infinite wave director. Pure logic — emits spawn events consumed by the game.
import { CONFIG } from '../config.js';

export const WAVE_EVENT = {
  SPAWN: 'spawn',
  BOSS: 'boss',
  WAVE: 'wave',
};

export class WaveDirector {
  constructor(difficulty, rng = Math.random) {
    this.diff = difficulty;
    this.rng = rng;
    this.wave = 1;
    this.waveTime = 0;
    this.spawnTimer = 1.4;
    this.events = [];
    this.bossSpawned = false;
    this.waveDuration = CONFIG.waves.duration;
    this.totalSpawned = 0;
  }

  get isBossWave() {
    return this.wave % CONFIG.waves.bossEvery === 0;
  }

  /** Seconds until the next wave. */
  get timeLeft() {
    return Math.max(0, this.waveDuration - this.waveTime);
  }

  /** Seconds between normal spawn ticks at the current wave. */
  get spawnInterval() {
    const raw = 1.22 - this.wave * 0.055;
    return Math.max(0.19, raw) / this.diff.spawnRate;
  }

  /** How many enemies each spawn tick creates. */
  get spawnBatch() {
    return 1 + Math.floor(this.wave / 3.5);
  }

  /** Threat multiplier shown in the HUD. */
  get threat() {
    return 1 + (this.diff.spawnRate - 1) * 0.5 + this.wave * 0.11;
  }

  reset() {
    this.wave = 1;
    this.waveTime = 0;
    this.spawnTimer = 1.4;
    this.events.length = 0;
    this.bossSpawned = false;
    this.totalSpawned = 0;
  }

  /**
   * Advance timers. Returns the list of events produced this tick:
   *  { type:'spawn', count, wave } | { type:'boss', wave } | { type:'wave', wave }
   */
  update(dt) {
    if (!(dt > 0)) return [];
    this.events = [];
    this.waveTime += dt;

    if (this.waveTime >= this.waveDuration) {
      this.waveTime -= this.waveDuration;
      this.wave++;
      this.bossSpawned = false;
      this.spawnTimer = Math.min(this.spawnTimer, 0.8);
      this.events.push({ type: WAVE_EVENT.WAVE, wave: this.wave });
    }

    if (this.isBossWave && !this.bossSpawned) {
      this.bossSpawned = true;
      this.events.push({ type: WAVE_EVENT.BOSS, wave: this.wave });
      this.spawnTimer = 2.2;
    }

    if (!this.isBossWave || this.bossSpawned) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer += this.spawnInterval;
        this.events.push({
          type: WAVE_EVENT.SPAWN,
          count: this.spawnBatch,
          wave: this.wave,
        });
        this.totalSpawned += this.spawnBatch;
      }
    }
    return this.events;
  }
}

/** Enemy HP multiplier for a given wave + difficulty. */
export function enemyHpScale(wave, diff) {
  return (1 + (wave - 1) * 0.085 + Math.max(0, wave - 10) ** 2 * 0.0022) * diff.hp;
}

/** Enemy damage multiplier for a given wave + difficulty. */
export function enemyDamageScale(wave, diff) {
  return (1 + Math.min(1.2, (wave - 1) * 0.022)) * diff.damage;
}
