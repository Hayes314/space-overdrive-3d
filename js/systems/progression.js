// XP / level curve. Pure functions.
import { CONFIG } from '../config.js';

/** XP required to advance from `level` to `level + 1`. */
export function xpForLevel(level) {
  const { base, perLevel, quad } = CONFIG.xp;
  return Math.round(base + perLevel * level + quad * level * level);
}

/** Total score -> level for a fresh run (used by the codex / previews). */
export function levelFromXp(totalXp) {
  let level = 1;
  let remain = totalXp;
  while (remain >= xpForLevel(level) && level < 999) {
    remain -= xpForLevel(level);
    level++;
  }
  return { level, remain };
}
