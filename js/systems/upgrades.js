// Roguelike upgrade pool. Pure data + functions; the UI just renders cards.

export const RARITY = {
  common: { label: '常規', color: '#5ad7ff', glow: 'rgba(90,215,255,.55)' },
  rare: { label: '稀有', color: '#b388ff', glow: 'rgba(179,136,255,.55)' },
  epic: { label: '史詩', color: '#ffd166', glow: 'rgba(255,209,102,.55)' },
};

export function createStats(base) {
  return {
    damage: base.baseDamage,
    baseDamage: base.baseDamage,
    fireInterval: base.baseFireInterval,
    multishot: 0,
    spread: base.spread,
    pierce: 0,
    critChance: 0.06,
    critMult: 2.2,
    maxHull: base.maxHull,
    maxShield: base.maxShield,
    shieldRegenMul: 1,
    speedMul: 1,
    accelMul: 1,
    drones: 0,
    blades: 0,
    magnet: 1,
    lifesteal: 0,
    boltSize: 1,
  };
}

export const UPGRADES = [
  {
    id: 'damage',
    name: '等離子超載',
    en: 'PLASMA OVERLOAD',
    icon: '✦',
    rarity: 'common',
    max: 8,
    desc: (l) => `主炮傷害 +${Math.round(18 * 0.9 ** l)}%`,
    apply: (s, l) => {
      s.damage += s.baseDamage * 0.18 * 0.9 ** l;
    },
  },
  {
    id: 'firerate',
    name: '快速循環',
    en: 'RAPID CYCLE',
    icon: '⚡',
    rarity: 'common',
    max: 8,
    desc: (l) => `射速 +${Math.round(13 * 0.9 ** l)}%`,
    apply: (s, l) => {
      s.fireInterval *= 1 / (1 + 0.13 * 0.9 ** l);
    },
  },
  {
    id: 'multishot',
    name: '離散彈道',
    en: 'SPLIT BARRAGE',
    icon: '⁂',
    rarity: 'epic',
    max: 4,
    desc: () => '每次射擊追加 1 道散射彈道',
    apply: (s) => {
      s.multishot = Math.min(4, s.multishot + 1);
      s.spread += 0.004;
    },
  },
  {
    id: 'pierce',
    name: '穿透彈頭',
    en: 'PIERCING ROUNDS',
    icon: '➤',
    rarity: 'rare',
    max: 3,
    desc: () => '子彈可多穿透 1 個敵人',
    apply: (s) => {
      s.pierce += 1;
    },
  },
  {
    id: 'crit',
    name: '暴擊矩陣',
    en: 'CRIT MATRIX',
    icon: '◈',
    rarity: 'rare',
    max: 5,
    desc: () => '暴擊率 +7%，暴擊傷害 +12%',
    apply: (s) => {
      s.critChance = Math.min(0.72, s.critChance + 0.07);
      s.critMult += 0.12;
    },
  },
  {
    id: 'hull',
    name: '船體裝甲',
    en: 'HULL PLATING',
    icon: '▣',
    rarity: 'common',
    max: 6,
    desc: () => '最大船體 +22，並修復該數值',
    apply: (s) => {
      s.maxHull += 22;
      s.hullBonus = (s.hullBonus || 0) + 22;
    },
  },
  {
    id: 'shield',
    name: '護盾電容',
    en: 'SHIELD CAPACITOR',
    icon: '◯',
    rarity: 'common',
    max: 6,
    desc: () => '護盾上限 +28，回復速度 +18%',
    apply: (s) => {
      s.maxShield += 28;
      s.shieldRegenMul += 0.18;
      s.shieldBonus = (s.shieldBonus || 0) + 28;
    },
  },
  {
    id: 'thrust',
    name: '推進器調校',
    en: 'THRUST TUNING',
    icon: '➤',
    rarity: 'common',
    max: 5,
    desc: () => '移動速度與加速度 +9%',
    apply: (s) => {
      s.speedMul += 0.09;
      s.accelMul += 0.09;
    },
  },
  {
    id: 'drone',
    name: '戰術無人機',
    en: 'DRONE WING',
    icon: '⌖',
    rarity: 'epic',
    max: 4,
    desc: () => '部署 1 架自動索敵無人機',
    apply: (s) => {
      s.drones += 1;
    },
  },
  {
    id: 'blade',
    name: '等離子光刃',
    en: 'PLASMA BLADE',
    icon: '✧',
    rarity: 'epic',
    max: 6,
    desc: () => '1 枚光刃環繞機身，可斬落敵彈',
    apply: (s) => {
      s.blades += 1;
    },
  },
  {
    id: 'magnet',
    name: '磁力牽引',
    en: 'MAGNETIC FIELD',
    icon: '◎',
    rarity: 'common',
    max: 3,
    desc: () => '能量水晶拾取半徑 +45%',
    apply: (s) => {
      s.magnet += 0.45;
    },
  },
  {
    id: 'siphon',
    name: '能量虹吸',
    en: 'ENERGY SIPHON',
    icon: '⇡',
    rarity: 'rare',
    max: 4,
    desc: () => '每次擊殺修復 1.5 船體',
    apply: (s) => {
      s.lifesteal += 1.5;
    },
  },
  {
    id: 'repair',
    name: '奈米修復',
    en: 'NANO REPAIR',
    icon: '＋',
    rarity: 'common',
    max: 99,
    desc: () => '立刻修復 45% 最大船體',
    apply: () => {},
  },
];

export const UPGRADE_BY_ID = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));

/** How many distinct upgrade levels the player owns. */
export function ownedCount(owned) {
  return Object.values(owned).reduce((a, b) => a + b, 0);
}

/**
 * Roll `count` distinct upgrade choices. Upgrades at max level are excluded;
 * `repair` is always available as a fallback.
 */
export function rollUpgrades(owned, rng = Math.random, count = 3) {
  const pool = UPGRADES.filter((u) => (owned[u.id] || 0) < u.max);
  const picks = [];
  const bag = pool.slice();
  while (picks.length < count && bag.length) {
    const idx = Math.floor(rng() * bag.length) % bag.length;
    picks.push(bag.splice(idx, 1)[0]);
  }
  // Fallback: if everything is maxed, offer repair anyway.
  if (!picks.length) {
    const repair = UPGRADE_BY_ID.repair;
    if (repair) picks.push(repair);
  }
  return picks;
}

/** Apply one level of an upgrade to the live stats object. */
export function applyUpgrade(stats, id, level) {
  const def = UPGRADE_BY_ID[id];
  if (!def) return null;
  def.apply(stats, level);
  return def;
}
