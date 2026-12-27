// Game Design Data Tables: DT_Weapons, DT_Armors, DT_Bosses, Combat Timings & Leveling

export const DT_WEAPONS = {
  Weapon_IronGreatsword: {
    id: 'Weapon_IronGreatsword',
    name: '生鐵大劍',
    subtitle: 'Iron Greatsword',
    style: 'iron',
    bladeLength: 1.55,
    baseDamage: 110,
    strengthScaling: 1.00,
    scalingGrade: 'C',
    poiseDamageBonus: 1.00,
    staminaCostMult: 1.00,
    price: 0,
    trailColor: [0.74, 0.86, 1.0],
    trailEmberRate: 0,
    ambientFire: false,
    hitSparkColor: [1.0, 0.65, 0.22],
    desc: '歷經百戰的標準雙手鐵劍，揮斬與精力消耗最為平衡。'
  },
  Weapon_KnightClaymore: {
    id: 'Weapon_KnightClaymore',
    name: '騎士雙手巨劍',
    subtitle: 'Knight Claymore',
    style: 'claymore',
    bladeLength: 1.72,
    baseDamage: 145,
    strengthScaling: 1.25,
    scalingGrade: 'B',
    poiseDamageBonus: 1.15,
    staminaCostMult: 0.95,
    price: 2500,
    trailColor: [0.90, 0.92, 0.72],
    trailEmberRate: 0,
    ambientFire: false,
    hitSparkColor: [1.0, 0.78, 0.35],
    desc: '修長輕巧的王國大劍，攻擊距離更長且更省精力。'
  },
  Weapon_ObsidianUltraGS: {
    id: 'Weapon_ObsidianUltraGS',
    name: '黑曜特大劍',
    subtitle: 'Obsidian Ultra Greatsword',
    style: 'obsidian',
    bladeLength: 1.88,
    baseDamage: 190,
    strengthScaling: 1.55,
    scalingGrade: 'A',
    poiseDamageBonus: 1.45,
    staminaCostMult: 1.20,
    price: 5000,
    trailColor: [1.0, 0.38, 0.08],
    trailEmberRate: 45,
    ambientFire: true,
    hitSparkColor: [1.0, 0.34, 0.06],
    desc: '劍刃常駐熔岩餘燼與火屬刀光，削韌與單發威力極為恐怖。'
  },
  Weapon_CinderKingGS: {
    id: 'Weapon_CinderKingGS',
    name: '灰燼王巨劍',
    subtitle: 'Greatsword of Cinder',
    style: 'cinder',
    bladeLength: 1.98,
    baseDamage: 235,
    strengthScaling: 1.80,
    scalingGrade: 'S',
    poiseDamageBonus: 1.60,
    staminaCostMult: 1.15,
    price: 9500,
    requiresBoss: 'Boss_CinderInquisitor',
    trailColor: [1.0, 0.74, 0.24],
    trailEmberRate: 55,
    ambientFire: true,
    hitSparkColor: [1.0, 0.76, 0.26],
    desc: '以餘燼王冠鑄造的聖火巨劍，揮動時捲起熾金烈焰。'
  }
};

export const DT_ARMORS = {
  Armor_KnightPlate: {
    id: 'Armor_KnightPlate',
    name: '流浪騎士鎧甲',
    subtitle: 'Medium Armor',
    style: 'medium',
    damageReduction: 0.15,
    poiseBonus: 10,
    rollDuration: 0.65,
    iframeStart: 0.04,
    iframeEnd: 0.40,
    rollDistance: 4.5,
    moveSpeed: 5.2,
    price: 0,
    weightLabel: '中負重 · 標準翻滾',
    desc: '標準中世紀板甲，防護與翻滾無敵幀均衡。'
  },
  Armor_ShadowBrigandine: {
    id: 'Armor_ShadowBrigandine',
    name: '影行輕甲',
    subtitle: 'Light Armor',
    style: 'light',
    damageReduction: 0.06,
    poiseBonus: 0,
    rollDuration: 0.56,
    iframeStart: 0.02,
    iframeEnd: 0.44,
    rollDistance: 5.3,
    moveSpeed: 5.85,
    price: 1800,
    weightLabel: '輕負重 · 疾速輕滾',
    desc: '極致靈活的輕裝皮甲，延長翻滾無敵幀與閃避距離。'
  },
  Armor_TitanIronclad: {
    id: 'Armor_TitanIronclad',
    name: '巨岩重鎧',
    subtitle: 'Heavy Armor',
    style: 'heavy',
    damageReduction: 0.34,
    poiseBonus: 35,
    rollDuration: 0.82,
    iframeStart: 0.07,
    iframeEnd: 0.32,
    rollDistance: 3.4,
    moveSpeed: 4.55,
    price: 3500,
    weightLabel: '重負重 · 肥滾高減傷',
    desc: '厚重鐵甲大幅減免傷害與硬直，但翻滾速度較沉重（肥滾）。'
  }
};

export const DT_BOSSES = [
  {
    id: 'Boss_IronWarden',
    meshId: 'warden',
    weaponType: 'warden_axe',
    order: 1,
    name: '鏽鐵守衛',
    title: 'Iron Warden',
    subtitle: '教學守門人 · 第一試煉',
    maxHP: 1200,
    maxPoise: 100,
    soulReward: 5000,
    moveSpeed: 3.2,
    strafeSpeed: 2.0,
    weaponReach: 2.75,
    attackDamageBase: 145,
    phase2Threshold: 0, // Single phase tutorial boss
    auraColor: [0.95, 0.45, 0.14],
    desc: '沉穩的守門鐵衛，擁有明顯「快慢刀」前搖與飛撲跳劈，適合練習翻滾時機。'
  },
  {
    id: 'Boss_CinderInquisitor',
    meshId: 'cinder_inquisitor',
    weaponType: 'cinder_halberd',
    order: 2,
    name: '燼火審判者',
    title: 'Cinder Inquisitor',
    subtitle: '中層菁英 · 第二試煉',
    maxHP: 2050,
    maxPoise: 125,
    soulReward: 10000,
    moveSpeed: 3.75,
    strafeSpeed: 2.5,
    weaponReach: 3.05,
    attackDamageBase: 185,
    phase2Threshold: 0,
    auraColor: [1.0, 0.38, 0.10],
    desc: '手持長柄烈焰戟的審判官，擅長遠距突刺、雙重迴旋斬與地面火環震波。'
  },
  {
    id: 'Boss_SovereignCinder',
    meshId: 'sovereign_cinder',
    weaponType: 'abyssal_blade',
    order: 3,
    name: '深淵灰燼王',
    title: 'Sovereign of Cinder',
    subtitle: '最終魔王 · 二階段覺醒',
    maxHP: 3200,
    maxPoise: 145,
    soulReward: 25000,
    moveSpeed: 4.1,
    strafeSpeed: 2.8,
    weaponReach: 3.25,
    attackDamageBase: 220,
    phase2Threshold: 0.50,
    auraColor: [1.0, 0.70, 0.22],
    desc: '血量跌破 50% 後點燃餘燼王冠進入二階段，釋放四連斬與烈焰隕星跳劈。'
  }
];

export const COMBAT_MOVES = {
  light1: {
    name: '輕擊 1 · 橫劈',
    stamina: 26,
    dmgMult: 1.00,
    poiseDamage: 28,
    startup: 0.36,
    activeEnd: 0.56,
    bufferStart: 0.42,
    bufferEnd: 0.74,
    total: 0.98,
    hitstop: 0.055,
    shake: 0.85,
    sparks: 30,
    hyperArmor: false,
    stepDist: 0.9
  },
  light2: {
    name: '輕擊 2 · 反手斬',
    stamina: 26,
    dmgMult: 1.08,
    poiseDamage: 30,
    startup: 0.32,
    activeEnd: 0.52,
    bufferStart: 0.38,
    bufferEnd: 0.68,
    total: 0.92,
    hitstop: 0.055,
    shake: 0.95,
    sparks: 34,
    hyperArmor: false,
    stepDist: 1.0
  },
  light3: {
    name: '輕擊 3 · 重縱劈',
    stamina: 30,
    dmgMult: 1.38,
    poiseDamage: 42,
    startup: 0.44,
    activeEnd: 0.66,
    bufferStart: 0.52,
    bufferEnd: 0.88,
    total: 1.18,
    hitstop: 0.085,
    shake: 1.30,
    sparks: 48,
    hyperArmor: true,
    stepDist: 1.3
  },
  heavy: {
    name: '重攻擊 · 蓄力破甲劈',
    stamina: 38,
    dmgMult: 1.85,
    poiseDamage: 58,
    startup: 0.58,
    activeEnd: 0.82,
    bufferStart: 0.68,
    bufferEnd: 1.05,
    total: 1.36,
    hitstop: 0.120,
    shake: 1.70,
    sparks: 72,
    hyperArmor: true,
    stepDist: 1.5
  }
};

export function getRequiredSouls(nextLevel) {
  return Math.round(600 * Math.pow(1.18, Math.max(0, nextLevel - 1)));
}

export function computeDerivedStats(vigor, endurance, strength) {
  // Soft cap at 20 Vigor as noted in GDD
  const vigorEff = vigor <= 20 ? (vigor - 10) * 35 : 10 * 35 + (vigor - 20) * 18;
  const maxHP = Math.round(400 + vigorEff);
  const maxStamina = Math.round(100 + (endurance - 10) * 6);
  const strengthBonus = (strength - 10) * 4.5;
  return { maxHP, maxStamina, strengthBonus };
}
