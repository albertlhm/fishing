/* 奥术摸鱼大师 · 文字版 —— 游戏引擎
 * 所有数值逻辑移植自 arcane-reelax（server/src），保持玩法与概率一致：
 * 抛竿节奏 6 秒/杆、每轮杆数 = max(100, 耐力×2)、爆率权重、数量阈值、
 * 经验/金币公式、稀有鱼硬保底、天气哈希轮换、专精成长。
 * 静态单机版：无账号/服务器，存档写入浏览器 localStorage。
 */
(function () {
  'use strict';

  const D = window.GAME_DATA;
  const SAVE_KEY = 'arcane-text-save-v1';
  const MAX_LEVEL = 20000;
  const CAST_INTERVAL_MS = 6000;
  const WEATHER_CYCLE_MS = 2 * 60 * 60 * 1000;

  // ---------- 常量（与原项目 constants.ts 一致） ----------
  const RARITY_ORDER = ['common', 'uncommon', 'fine', 'rare', 'epic', 'legendary', 'mythic', 'exotic', 'arcane'];
  const RARITY_NAME = {
    common: '普通', uncommon: '罕见', fine: '精良', rare: '稀有', epic: '史诗',
    legendary: '传说', mythic: '神话', exotic: '奇异', arcane: '奥秘',
  };
  const RARITY_XP_MULT = {
    common: 1.05, uncommon: 1.15, fine: 1.3, rare: 1.5, epic: 1.8,
    legendary: 2.2, mythic: 2.8, exotic: 3.6, arcane: 5.0,
  };
  const FISH_RARITY_WEIGHTS = {
    common: { baseWeight: 550000000, luckSensitivity: 0 },
    uncommon: { baseWeight: 280000000, luckSensitivity: 0.02 },
    fine: { baseWeight: 120000000, luckSensitivity: 0.05 },
    rare: { baseWeight: 40000000, luckSensitivity: 0.1 },
    epic: { baseWeight: 9881800, luckSensitivity: 0.25 },
    legendary: { baseWeight: 100000, luckSensitivity: 1.7 },
    mythic: { baseWeight: 16000, luckSensitivity: 1.7 },
    exotic: { baseWeight: 2000, luckSensitivity: 1.5 },
    arcane: { baseWeight: 200, luckSensitivity: 2 },
  };
  const FISH_QUANTITY_THRESHOLDS = {
    common: [25, 100, 200, 350, 550, 800, 1100, 1400, 1700, 2200, 2800, 3500, 4500, 6000, 8000, 11000, 15000, 20000, 27000, 36000, 48000],
    uncommon: [50, 200, 400, 650, 900, 1250, 1700, 2300, 3000, 4000, 5500, 7500, 10000, 14000, 19000, 26000, 35000, 47000],
    fine: [300, 600, 900, 1300, 1700, 2300, 3100, 4200, 5700, 7800, 10500, 14000, 19000, 26000, 35000, 47000],
    rare: [600, 1100, 1700, 2400, 3300, 4500, 6200, 8500, 11500, 15500, 21000, 28000, 38000, 50000],
    epic: [900, 1700, 2600, 3800, 5400, 7600, 10500, 14500, 20000, 27500, 38000, 50000],
    legendary: [], mythic: [], exotic: [], arcane: [],
  };
  const CATEGORY_WEIGHTS = { fish: 980000, relic: 5000, gear: 10000, chest: 5000 };
  const PITY_STRENGTH = { startsAt: 15000, capsAt: 50000, step: 5000, bonuses: { mythic: 0.05, exotic: 0.1, arcane: 0.25 } };
  const LEVEL_EXP = (level) => Math.floor(100 + 29.0908424 * Math.pow(level, 1.5614014));
  const STAT_COST_PER_POINT = 10000;
  const STAT_RESET_COST = 10000;

  // 装备（gearGeneration.ts）
  const GEAR_TEMPLATES = [
    { id: 'river_circlet', name: '潮纹额冠', slot: 'head', alloc: { strength: 0.263, intelligence: 0.224, luck: 0.289, endurance: 0.224 }, omit: { strength: 0.28, intelligence: 0.22, luck: 0.20, endurance: 0.30 } },
    { id: 'angler_coat', name: '渡水长衣', slot: 'chest', alloc: { strength: 0.257, intelligence: 0.320, luck: 0.251, endurance: 0.171 }, omit: { strength: 0.25, intelligence: 0.15, luck: 0.225, endurance: 0.375 } },
    { id: 'current_leggings', name: '顺流绑腿', slot: 'legs', alloc: { strength: 0.233, intelligence: 0.238, luck: 0.339, endurance: 0.191 }, omit: { strength: 0.28, intelligence: 0.22, luck: 0.156, endurance: 0.344 } },
    { id: 'stonewater_boots', name: '踏石靴', slot: 'boots', alloc: { strength: 0.234, intelligence: 0.266, luck: 0.294, endurance: 0.206 }, omit: { strength: 0.333, intelligence: 0.179, luck: 0.256, endurance: 0.231 } },
    { id: 'linekeeper_gloves', name: '守线手套', slot: 'gloves', alloc: { strength: 0.201, intelligence: 0.309, luck: 0.333, endurance: 0.158 }, omit: { strength: 0.318, intelligence: 0.068, luck: 0.159, endurance: 0.455 } },
    { id: 'tide_ring', name: '潮声戒指', slot: 'ring', alloc: { strength: 0.201, intelligence: 0.276, luck: 0.228, endurance: 0.294 }, omit: { strength: 0.217, intelligence: 0.217, luck: 0.304, endurance: 0.261 } },
    { id: 'moon_amulet', name: '月汐护符', slot: 'amulet', alloc: { strength: 0.300, intelligence: 0.272, luck: 0.252, endurance: 0.176 }, omit: { strength: 0.118, intelligence: 0.275, luck: 0.216, endurance: 0.392 } },
    { id: 'bobber_charm', name: '浮标符咒', slot: 'charm', alloc: { strength: 0.248, intelligence: 0.259, luck: 0.271, endurance: 0.222 }, omit: { strength: 0.207, intelligence: 0.207, luck: 0.207, endurance: 0.379 } },
  ];
  const SLOT_NAME = { head: '头', chest: '衣', legs: '腿', boots: '靴', gloves: '手', ring: '戒', amulet: '符', charm: '咒' };
  const GEAR_STATS = ['strength', 'intelligence', 'luck', 'endurance'];
  const STAT_BUDGET_BASE = [3.75, 6.25, 8.75, 12.5, 16.25, 22.5, 27.5, 35, 45];
  const STAT_BUDGET_STEP = [0.75, 1.25, 1.75, 2.5, 3.25, 4.5, 5.5, 7, 9];
  const UPGRADE_MULTIPLIERS = [1, 1.17, 1.35, 1.56, 1.8, 2.07, 2.38, 2.73, 3.14, 3.65, 4.23];
  const GEAR_SELL = { common: 7500, uncommon: 15000, fine: 25000, rare: 50000, epic: 100000, legendary: 200000, mythic: 400000, exotic: 800000, arcane: 1600000 };
  const GEAR_UPGRADE_BASE = { common: 13125, uncommon: 26250, fine: 43750, rare: 87500, epic: 175000, legendary: 350000, mythic: 612500, exotic: 1225000, arcane: 2450000 };
  const STAT_NAME = { strength: '力量', intelligence: '智力', luck: '运气', endurance: '耐力' };

  // 专精（mastery.ts）
  const MASTERY_RARITIES = RARITY_ORDER.slice();
  const MASTERY_BASE = { common: 100, uncommon: 75, fine: 50, rare: 30, epic: 15, legendary: 8, mythic: 4, exotic: 2, arcane: 1 };

  // 签到（constants.ts DAILY_CHECKIN_REWARDS）
  const CHECKIN_REWARDS = [
    { day: 1, gold: 100000, relics: 50, fragments: 0, chest: null },
    { day: 2, gold: 100000, relics: 0, fragments: 10, chest: null },
    { day: 3, gold: 0, relics: 0, fragments: 0, chest: '魔法宝箱' },
    { day: 4, gold: 0, relics: 200, fragments: 0, chest: null },
    { day: 5, gold: 0, relics: 0, fragments: 0, chest: '神话宝箱' },
    { day: 6, gold: 0, relics: 0, fragments: 25, chest: null },
    { day: 7, gold: 0, relics: 0, fragments: 0, chest: '奥术宝箱' },
  ];

  // ================= 遗物商店（routes/shop.ts + seed/run.ts）=================
  // 临时增益：个人经验 / 力量 / 运气。bp = bonusBasisPoints（10000 = +100%）
  const SHOP_BUFFS = [
    { id: 'relic-xp-i', name: '潮痕研习 I', desc: '个人经验 +30%', shop: 'relic', currency: 'relic', cat: 'experience', bp: 3000, price: 75, seconds: 1800 },
    { id: 'relic-xp-ii', name: '潮痕研习 II', desc: '个人经验 +75%', shop: 'relic', currency: 'relic', cat: 'experience', bp: 7500, price: 150, seconds: 1800 },
    { id: 'relic-strength-i', name: '渊流臂力 I', desc: '有效力量 +10%', shop: 'relic', currency: 'relic', cat: 'strength', bp: 1000, price: 75, seconds: 1800 },
    { id: 'relic-strength-ii', name: '渊流臂力 II', desc: '有效力量 +25%', shop: 'relic', currency: 'relic', cat: 'strength', bp: 2500, price: 150, seconds: 1800 },
    { id: 'relic-luck-i', name: '星鳞灵感 I', desc: '有效运气 +10%', shop: 'relic', currency: 'relic', cat: 'luck', bp: 1000, price: 75, seconds: 1800 },
    { id: 'relic-luck-ii', name: '星鳞灵感 II', desc: '有效运气 +25%', shop: 'relic', currency: 'relic', cat: 'luck', bp: 2500, price: 150, seconds: 1800 },
    { id: 'fragment-personal-xp', name: '碎光顿悟', desc: '个人经验 +25%', shop: 'fragment', currency: 'fragment', cat: 'experience', bp: 2500, price: 20, seconds: 7200 },
  ];
  const SHOP_BUFF_BY_ID = new Map(SHOP_BUFFS.map((b) => [b.id, b]));
  // 周兑换（WEEKLY_EXCHANGE_CONFIG）：价格随本周已兑量指数增长
  const WEEKLY_EXCHANGE_CONFIG = {
    relic: { limit: 3000, basePrice: 3000, growthBp: 15000 },
    fragment: { limit: 300, basePrice: 30000, growthBp: 10000 },
  };
  const FRAGMENT_WEEKLY_LIMIT = 1000;
  const RELICS_PER_FRAGMENT = 5;

  function weekStartInfo(nowMs) {
    const china = new Date((nowMs || Date.now()) + 8 * 3600 * 1000);
    const day = (china.getUTCDay() + 6) % 7;
    const monday = new Date(Date.UTC(china.getUTCFullYear(), china.getUTCMonth(), china.getUTCDate() - day));
    const p = (n) => String(n).padStart(2, '0');
    const key = `${monday.getUTCFullYear()}-${p(monday.getUTCMonth() + 1)}-${p(monday.getUTCDate())}`;
    const endsAt = Date.UTC(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate() + 7) - 8 * 3600 * 1000;
    return { key, endsAt };
  }
  function weeklyUnitPrice(target, sold) {
    const c = WEEKLY_EXCHANGE_CONFIG[target];
    const progress = c.limit > 0 ? Math.max(0, sold) / c.limit : 0;
    return Math.floor(c.basePrice * Math.pow(1 + c.growthBp / 10000, progress));
  }
  function weeklyExchangeCost(target, sold, qty) {
    let cost = 0;
    for (let i = 0; i < qty; i += 1) cost += weeklyUnitPrice(target, sold + i);
    return cost;
  }

  // ================= 任务（services/quests.ts）=================
  const QUEST_PERIODS = ['daily', 'weekly', 'monthly'];
  const QUEST_SLOTS = 5;
  const QUEST_REROLL_COST = 100000;
  const QUEST_REWARD_RELICS = { daily: 50, weekly: 150, monthly: 300 };

  // PERIOD_TARGETS：日/周/月各自的达成量，原样照搬
  const QUEST_TARGETS = {
    daily: {
      castsTotal: 320, castsOnline: 300, castsOffline: 300, weatherCasts: 300,
      fishTotal: 750, fishBiome: 540,
      rarity: { uncommon: 250, fine: 120, rare: 60, epic: 25, legendary: 3 },
      bait: 180, paidBaitCasts: 200, paidBaitFish: 400, chests: 2, gear: 3,
    },
    weekly: {
      castsTotal: 7700, castsOnline: 3700, castsOffline: 4000, weatherCasts: 4000,
      fishTotal: 12000, fishBiome: 9000,
      rarity: { uncommon: 3500, fine: 1200, rare: 500, epic: 250, legendary: 20 },
      bait: 3200, paidBaitCasts: 3000, paidBaitFish: 6000, chests: 20, gear: 35,
    },
    monthly: {
      castsTotal: 16000, castsOnline: 14000, castsOffline: 15000, weatherCasts: 15000,
      fishTotal: 33100, fishBiome: 21000,
      rarity: { uncommon: 12000, fine: 5000, rare: 2000, epic: 900, legendary: 80 },
      bait: 12000, paidBaitCasts: 12000, paidBaitFish: 22000, chests: 80, gear: 140,
    },
  };

  const QUEST_CATEGORY = {
    casts_total: 'fishing', casts_in_mode: 'fishing', fish_total: 'fishing',
    paid_bait_used: 'resources', fish_with_paid_bait: 'resources', fish_with_specific_bait: 'resources',
    chests_found: 'discovery', gear_found: 'discovery', fish_rarity_at_least: 'discovery',
    casts_in_weather: 'conditions', fish_in_biome: 'exploration',
  };

  const BAIT_TIER_NAME = { basic: '基础饵', low: '低级饵', medium: '中级饵', high: '高级饵', supreme: '顶级饵' };

  // ================= 专精天赋（seed/run.ts TALENTS）=================
  const TALENTS = [
    { id: 'seasoned_angler', name: '渊博垂钓者', desc: '所有地图抛竿经验 +5%', per: 500, max: 10, unit: 'bp' },
    { id: 'steady_income_i', name: '稳定收益 I', desc: '每杆直接金币最大值 +100', per: 100, max: 10, unit: 'flat' },
    { id: 'steady_income_ii', name: '稳定收益 II', desc: '每杆直接金币最小值 +50', per: 50, max: 10, unit: 'flat', pre: 'steady_income_i', preRank: 1 },
    { id: 'gilded_instinct_i', name: '金风感知 I', desc: '金风时直接金币最大值额外 +300', per: 300, max: 10, unit: 'flat' },
    { id: 'gilded_instinct_ii', name: '金风感知 II', desc: '金风时直接金币最小值额外 +100', per: 100, max: 10, unit: 'flat', pre: 'gilded_instinct_i', preRank: 1 },
  ];
  const TALENT_MAP = new Map(TALENTS.map((t) => [t.id, t]));
  const TALENT_RESET_GOLD = 50000000;
  const TALENT_RESET_RELICS = 2500;

  // ================= 泰坦鱼（services/titanFish.ts）=================
  const TITAN_SCALE = 100000;
  const TITAN_UNITS_PER_STRENGTH = 5;
  const TITAN_RARITIES = new Set(['legendary', 'mythic', 'exotic', 'arcane']);

  // 多人系统依赖、单机无法达成的成就（市场交易 / 个人赛 / 公会赛 / 赞助）
  const ACH_BLOCKED = /^(market_trade_|personal_tournaments_|guild_tournaments_)/;
  const ACH_BLOCKED_IDS = new Set(['angel_round_arrived']);

  // ---------- 索引 ----------
  const fishById = new Map();  const fishPool = new Map();
  const fishByBiome = new Map();
  for (const f of D.fish) {
    fishById.set(f.id, f);
    const k = f.b + ':' + f.r;
    if (!fishPool.has(k)) fishPool.set(k, []);
    fishPool.get(k).push(f);
    if (!fishByBiome.has(f.b)) fishByBiome.set(f.b, []);
    fishByBiome.get(f.b).push(f);
  }
  for (const arr of fishPool.values()) arr.sort((a, b) => (a.id < b.id ? -1 : 1));
  for (const arr of fishByBiome.values()) arr.sort((a, b) => (a.id < b.id ? -1 : 1));
  const biomeById = new Map(D.biomes.map((b) => [b.id, b]));
  const rodById = new Map(D.rods.map((r) => [r.id, r]));
  const baitById = new Map(D.baits.map((b) => [b.id, b]));
  const weatherById = new Map(D.weather.map((w) => [w.id, w]));

  // ---------- 工具 ----------
  const rand = Math.random;
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function levelMultiplier(level) {
    return level <= 1000 ? level : 1000 + (level - 1000) / 2.5;
  }

  // ---------- 天气：与原项目一致的确定性哈希 ----------
  const UINT32_RANGE = 2 ** 32;
  function hashSeed(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i += 1) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function mix32(value) {
    let n = value >>> 0;
    n ^= n >>> 16;
    n = Math.imul(n, 2146121005);
    n ^= n >>> 15;
    n = Math.imul(n, 2221713035);
    n ^= n >>> 16;
    return n >>> 0;
  }
  function firstPrngRoll(seedStr) {
    return mix32(hashSeed(seedStr) ^ Math.imul(1, 2654435761)) / UINT32_RANGE;
  }
  function weatherFor(biomeId, nowMs) {
    const cycleIndex = Math.floor(nowMs / WEATHER_CYCLE_MS);
    const cycleStart = cycleIndex * WEATHER_CYCLE_MS;
    const candidates = D.weather.filter((w) => w.weight > 0 && !w.exclude.includes(biomeId));
    const endsAt = cycleStart + WEATHER_CYCLE_MS;
    if (!candidates.length) return { weather: weatherById.get('clear'), startedAt: cycleStart, endsAt };
    const total = candidates.reduce((s, w) => s + Math.max(0, w.weight), 0);
    let roll = firstPrngRoll(`weather:${biomeId}:${String(cycleIndex)}`) * total;
    let chosen = candidates[candidates.length - 1];
    for (const w of candidates) {
      roll -= Math.max(0, w.weight);
      if (roll < 0) { chosen = w; break; }
    }
    return { weather: chosen, startedAt: cycleStart, endsAt };
  }

  // ---------- 爆率 ----------
  function luckSensitivityBonuses(luck) {
    if (luck < PITY_STRENGTH.startsAt) return {};
    const steps = (Math.min(PITY_STRENGTH.capsAt, Math.max(PITY_STRENGTH.startsAt, luck)) - PITY_STRENGTH.startsAt) / PITY_STRENGTH.step;
    const out = {};
    for (const [r, b] of Object.entries(PITY_STRENGTH.bonuses)) out[r] = b * steps;
    return out;
  }

  function fishRarityProbabilities(args) {
    const minIndex = Math.max(0, args.minRarityIndex);
    const maxIndex = Math.min(RARITY_ORDER.length - 1, args.maxRarityIndex);
    const effectiveLuck = Math.max(0, args.selectedLuck) + Math.max(0, args.baitLuck);
    const bonuses = luckSensitivityBonuses(Math.max(0, args.selectedLuck));
    const entries = RARITY_ORDER.slice(minIndex, maxIndex + 1).map((rarity) => {
      const def = FISH_RARITY_WEIGHTS[rarity];
      const baitMult = (args.baitMultipliers && args.baitMultipliers[rarity]) || 1;
      const weatherMult = (args.weatherMultipliers && args.weatherMultipliers[rarity]) || 1;
      const combined = Math.max(0, baitMult + weatherMult - 1);
      const sensitivity = def.luckSensitivity + (bonuses[rarity] || 0);
      return { rarity, weight: def.baseWeight * (1 + (effectiveLuck / 100) * sensitivity) * combined };
    });
    const total = entries.reduce((s, e) => s + Math.max(0, e.weight), 0);
    return entries.map((e) => ({ rarity: e.rarity, probability: total > 0 ? Math.max(0, e.weight) / total : 0 }));
  }

  function rollRarity(args) {
    const probs = fishRarityProbabilities(args);
    let roll = rand();
    for (const p of probs) {
      roll -= p.probability;
      if (roll <= 0) return p.rarity;
    }
    return probs.length ? probs[probs.length - 1].rarity : 'common';
  }

  function categoryProbabilities(args) {
    const entries = [
      { category: 'fish', weight: CATEGORY_WEIGHTS.fish },
      { category: 'relic', weight: args.allowsRelic ? CATEGORY_WEIGHTS.relic * (args.weatherRelicMultiplier || 1) : 0 },
      { category: 'gear', weight: args.allowsGear ? CATEGORY_WEIGHTS.gear * (args.gearRodMultiplier || 1) * (args.weatherGearMultiplier || 1) : 0 },
      { category: 'chest', weight: args.allowsChest ? CATEGORY_WEIGHTS.chest * (args.chestRodMultiplier || 1) : 0 },
    ];
    const total = entries.reduce((s, e) => s + Math.max(0, e.weight), 0);
    return entries.map((e) => ({ category: e.category, probability: total > 0 ? Math.max(0, e.weight) / total : 0 }));
  }

  function rollCategory(args) {
    const probs = categoryProbabilities(args);
    let roll = rand();
    for (const p of probs) {
      roll -= p.probability;
      if (roll <= 0) return p.category;
    }
    return 'fish';
  }

  function maximumFishQuantity(rarity, strength) {
    const thresholds = FISH_QUANTITY_THRESHOLDS[rarity] || [];
    return 1 + thresholds.filter((t) => strength >= t).length;
  }

  function computeRareFishHardPity(args) {
    const selectedLuck = Math.max(0, args.selectedLuck || 0);
    const baitLuck = Math.max(0, (args.bait && args.bait.luck) || 0);
    const cats = categoryProbabilities({
      allowsRelic: Boolean(args.bait && args.bait.relic),
      allowsGear: Boolean(args.bait && args.bait.gear),
      allowsChest: Boolean(args.bait && args.bait.chest),
      weatherGearMultiplier: (args.weather && args.weather.gearCat) || 1,
      weatherRelicMultiplier: (args.weather && args.weather.relicCat) || 1,
    });
    const fishProb = (cats.find((c) => c.category === 'fish') || {}).probability || 0.98;
    const rarities = fishRarityProbabilities({
      minRarityIndex: (args.bait && args.bait.min) || 0,
      maxRarityIndex: (args.bait && args.bait.max) != null ? args.bait.max : 8,
      selectedLuck,
      baitLuck,
      baitMultipliers: (args.bait && args.bait.mult) || {},
      weatherMultipliers: (args.weather && args.weather.rarity) || {},
    });
    const exoticProb = fishProb * ((rarities.find((r) => r.rarity === 'exotic') || {}).probability || 0);
    const arcaneProb = fishProb * ((rarities.find((r) => r.rarity === 'arcane') || {}).probability || 0);
    return {
      exoticHardPityCasts: exoticProb > 0 ? Math.max(1, Math.ceil(2 / exoticProb)) : null,
      arcaneHardPityCasts: arcaneProb > 0 ? Math.max(1, Math.ceil(2 / arcaneProb)) : null,
    };
  }

  // ---------- 装备 ----------
  function qualityStarsFor(q) { return q >= 100 ? 5 : q >= 81 ? 4 : q >= 51 ? 3 : q >= 26 ? 2 : 1; }
  function gearStatBudget(rarityIndex, quality) {
    const i = clamp(rarityIndex, 0, STAT_BUDGET_BASE.length - 1);
    return Math.floor(STAT_BUDGET_BASE[i] + clamp(quality, 0, 100) * STAT_BUDGET_STEP[i]);
  }
  function gearStatCount(rarity) {
    const i = RARITY_ORDER.indexOf(rarity);
    if (i <= 0) return 1;
    if (i <= 2) return 2;
    if (i === 3) return rand() < 0.45 ? 3 : 2;
    if (i >= 8) return 4;
    return 3;
  }
  function rollGearStats(templateId, quality, rarity) {
    const tpl = GEAR_TEMPLATES.find((t) => t.id === templateId) || GEAR_TEMPLATES[0];
    const rarityIndex = RARITY_ORDER.indexOf(rarity);
    const count = gearStatCount(rarity);
    const selected = [];
    while (selected.length < count) {
      const avail = GEAR_STATS.filter((s) => !selected.includes(s));
      if (!avail.length) break;
      const weights = avail.map((s) => Math.max(0.0001, tpl.omit[s]));
      const total = weights.reduce((a, b) => a + b, 0);
      let roll = rand() * total;
      let chosen = avail[avail.length - 1];
      for (let i = 0; i < avail.length; i += 1) {
        roll -= weights[i];
        if (roll <= 0) { chosen = avail[i]; break; }
      }
      selected.push(chosen);
    }
    const budget = gearStatBudget(rarityIndex, quality);
    const randomWeights = selected.map((s) => tpl.alloc[s] * (0.2 + rand() * 1.8));
    const weightTotal = randomWeights.reduce((a, b) => a + b, 0) || 1;
    const remaining = Math.max(0, budget - selected.length);
    const exact = randomWeights.map((w) => 1 + (remaining * w) / weightTotal);
    const allocated = exact.map(Math.floor);
    let remainder = budget - allocated.reduce((a, b) => a + b, 0);
    const order = exact.map((v, i) => ({ i, f: v - allocated[i] })).sort((a, b) => b.f - a.f);
    for (let i = 0; i < remainder; i += 1) allocated[order[i % order.length].i] += 1;
    const stats = { strength: 0, intelligence: 0, luck: 0, endurance: 0 };
    selected.forEach((s, i) => { stats[s] = allocated[i]; });
    return stats;
  }
  function gearStatsAtLevel(baseStats, level) {
    const mult = UPGRADE_MULTIPLIERS[clamp(Math.floor(level), 0, 10)];
    const out = {};
    for (const s of GEAR_STATS) out[s] = Math.floor((Number(baseStats[s]) || 0) * mult);
    return out;
  }
  function gearUpgradeCost(rarity, level) {
    if (level < 0 || level >= 10) return 0;
    return Math.floor((GEAR_UPGRADE_BASE[rarity] || 0) * Math.pow(1.75, level));
  }

  // ---------- 状态 ----------
  function newState() {
    return {
      v: 1,
      createdAt: Date.now(),
      level: 1, exp: 0, gold: 0, relics: 0, fragments: 0,
      name: '潮汐旅人',
      base: { strength: 0, intelligence: 0, luck: 0, endurance: 100 },
      unspent: 0,
      biome: 'b_001',
      unlocked: { b_001: true },
      rod: 'novice_rod',
      rods: { novice_rod: { level: 1 } },
      bait: 'bait_basic',
      baits: {},
      // 全局自动补饵：开启后所有付费鱼饵用完都自动买 qty 个，不再切回基础饵
      baitAuto: { on: false, qty: 100 },
      autoSell: { on: false, maxRarity: 'fine' },
      activities: { day: '', bounty: 0, bountyDone: false, commissionBiome: '', commission: 0, commissionDone: false, week: '', seasonFish: 0, seasonDone: false, streak: 0, bestStreak: 0 },
      fish: {},
      codex: {},
      gear: [],
      gearSeq: 1,
      equipped: {},
      mastery: {},
      metrics: { startedAt: Date.now(), gold: 0, exp: 0, rarity: {}, biome: {} },
      pity: { exCur: 0, exMax: 0, arCur: 0, arMax: 0 },
      casts: 0, totalFish: 0, totalGear: 0, totalChests: 0, totalRelicDrops: 0,
      checkin: { last: null, cycle: 1 },
      run: null,
      history: { best: null, catches: [], offline: null, collectionReward: {} },
      // 任务 / 成就 / 天赋 / 泰坦鱼
      quests: {},
      ach: {},
      title: null,
      talents: {},
      fishValue: {},
      // 遗物商店：生效中的增益 + 本周兑换记录（按周 key 存，跨周自动失效）
      shop: { buffs: [], exchange: {} },
      tally: newTally(),
    };
  }

  function newTally() {
    return {
      onlineCasts: 0, offlineCasts: 0, chestsOpened: 0, gearUpgrades: 0, npcSold: 0,
      relicsTotal: 0, rodLevelsGained: 0, loginDays: 0, lastDay: null,
      weatherCasts: {}, baitCasts: {}, biomeCasts: {},
      firstLegendary: 0, firstMythic: 0, firstExotic: 0, firstArcane: 0,
    };
  }

  // 玩家名：旧档缺字段补默认，最长 16 字，去掉控制字符
  function normalizeName(raw) {
    if (typeof raw !== 'string') return '潮汐旅人';
    const clean = raw.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 16);
    return clean || '潮汐旅人';
  }

  function rename(value) {
    const name = normalizeName(value);
    if (!name) return { ok: false, msg: '名字不能为空。' };
    state.name = name;
    save();
    return { ok: true, msg: `已改名为「${name}」。` };
  }

  // 旧档兼容：补齐 shop 字段，不改任何已有数值
  function normalizeShop(raw) {
    const out = { buffs: [], exchange: {} };
    if (raw && typeof raw === 'object') {
      if (Array.isArray(raw.buffs)) out.buffs = raw.buffs.filter((b) => b && SHOP_BUFF_BY_ID.has(b.id) && Number(b.endsAt) > 0);
      if (raw.exchange && typeof raw.exchange === 'object') out.exchange = raw.exchange;
    }
    return out;
  }

  // 旧档兼容：补齐全局自动补饵字段，默认关闭（与原版一致），不改任何已有数值
  function normalizeBaitAuto(raw) {
    const out = { on: false, qty: 100 };
    if (raw && typeof raw === 'object') {
      out.on = Boolean(raw.on);
      const q = Math.floor(Number(raw.qty));
      if (Number.isFinite(q) && q >= 1) out.qty = Math.min(9999, q);
    }
    return out;
  }

  function shopState() {
    if (!state.shop) state.shop = normalizeShop(null);
    return state.shop;
  }

  // 生效中的增益：同 id 可续期（购买时叠加时长），过期不生效
  function activeBuffs(nowMs) {
    const now = nowMs || Date.now();
    const list = shopState().buffs.filter((b) => b.endsAt > now);
    const out = { expBp: 0, strengthBp: 0, luckBp: 0, list: [] };
    for (const b of list) {
      const def = SHOP_BUFF_BY_ID.get(b.id);
      if (!def) continue;
      if (def.cat === 'experience') out.expBp += def.bp;
      else if (def.cat === 'strength') out.strengthBp += def.bp;
      else if (def.cat === 'luck') out.luckBp += def.bp;
      out.list.push({ id: b.id, name: def.name, cat: def.cat, bp: def.bp, endsAt: b.endsAt });
    }
    return out;
  }

  // 本周兑换记录（跨周自动清零，沿用原版中国时区周一起算）
  function exchangeState(nowMs) {
    const wk = weekStartInfo(nowMs);
    const sh = shopState();
    if (!sh.exchange || sh.exchange.week !== wk.key) {
      sh.exchange = { week: wk.key, relicSold: 0, fragmentSold: 0, fragToRelic: 0 };
    }
    return { ...sh.exchange, endsAt: wk.endsAt };
  }

  function shopPublic(nowMs) {
    const now = nowMs || Date.now();
    const ex = exchangeState(now);
    return {
      balances: { gold: state.gold, relics: state.relics, fragments: state.fragments },
      buffs: activeBuffs(now).list,
      weekly: (['relic', 'fragment']).map((target) => {
        const c = WEEKLY_EXCHANGE_CONFIG[target];
        const sold = target === 'relic' ? ex.relicSold : ex.fragmentSold;
        return {
          target, limit: c.limit, sold, remaining: Math.max(0, c.limit - sold),
          unitPrice: sold < c.limit ? weeklyUnitPrice(target, sold) : null,
          endsAt: ex.endsAt,
        };
      }),
      fragmentExchange: {
        relicsPerFragment: RELICS_PER_FRAGMENT,
        limit: FRAGMENT_WEEKLY_LIMIT,
        spent: ex.fragToRelic,
        remaining: Math.max(0, FRAGMENT_WEEKLY_LIMIT - ex.fragToRelic),
        endsAt: ex.endsAt,
      },
    };
  }

  function buyShopBuff(id) {
    const def = SHOP_BUFF_BY_ID.get(id);
    if (!def) return { ok: false, msg: '没有这个商品。' };
    const bal = def.currency === 'fragment' ? 'fragments' : 'relics';
    if (state[bal] < def.price) return { ok: false, msg: `${bal === 'relics' ? '遗物' : '碎片'}不足，需要 ${def.price}。` };
    state[bal] -= def.price;
    const sh = shopState();
    sh.buffs = sh.buffs.filter((b) => b.id !== id || b.endsAt > Date.now());
    const existing = sh.buffs.find((b) => b.id === id);
    if (existing) existing.endsAt += def.seconds * 1000;
    else sh.buffs.push({ id, endsAt: Date.now() + def.seconds * 1000 });
    save();
    const mins = Math.round(def.seconds / 60);
    return { ok: true, msg: `购买「${def.name}」成功，${def.desc} 生效 ${mins} 分钟。` };
  }

  function weeklyExchange(target, qty) {
    const c = WEEKLY_EXCHANGE_CONFIG[target];
    if (!c || !Number.isFinite(qty) || qty <= 0) return { ok: false, msg: '参数无效。' };
    qty = Math.floor(qty);
    const ex = exchangeState();
    const sold = target === 'relic' ? ex.relicSold : ex.fragmentSold;
    if (qty > c.limit - sold) return { ok: false, msg: '本周兑换额度不足。' };
    const cost = weeklyExchangeCost(target, sold, qty);
    if (state.gold < cost) return { ok: false, msg: `金币不足，需要 ${fmt(cost)}。` };
    state.gold -= cost;
    if (target === 'relic') { state.relics += qty; state.shop.exchange.relicSold = sold + qty; }
    else { state.fragments += qty; state.shop.exchange.fragmentSold = sold + qty; }
    save();
    return { ok: true, msg: `兑换 ${qty} ${target === 'relic' ? '遗物' : '碎片'}成功，花费 ${fmt(cost)} 金。` };
  }

  function fragmentToRelic(qty) {
    if (!Number.isFinite(qty) || qty <= 0) return { ok: false, msg: '参数无效。' };
    qty = Math.floor(qty);
    const ex = exchangeState();
    if (qty > FRAGMENT_WEEKLY_LIMIT - ex.fragToRelic) return { ok: false, msg: '本周碎片兑换额度不足。' };
    if (state.fragments < qty) return { ok: false, msg: '碎片不足。' };
    state.fragments -= qty;
    const gained = qty * RELICS_PER_FRAGMENT;
    state.relics += gained;
    state.shop.exchange.fragToRelic = ex.fragToRelic + qty;
    save();
    return { ok: true, msg: `${qty} 碎片兑换 ${gained} 遗物成功。` };
  }

  let state = null;
  const listeners = new Set();
  function emit(type, payload) { for (const fn of listeners) fn(type, payload); }
  function on(fn) { listeners.add(fn); return () => listeners.delete(fn); }

  function load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        state = Object.assign(newState(), parsed);
        state.name = normalizeName(parsed.name);
        state.base = Object.assign({ strength: 0, intelligence: 0, luck: 0, endurance: 100 }, parsed.base || {});
        state.pity = Object.assign({ exCur: 0, exMax: 0, arCur: 0, arMax: 0 }, parsed.pity || {});
        state.checkin = Object.assign({ last: null, cycle: 1 }, parsed.checkin || {});
        state.quests = parsed.quests && typeof parsed.quests === 'object' ? parsed.quests : {};
        state.ach = parsed.ach && typeof parsed.ach === 'object' ? parsed.ach : {};
        state.talents = parsed.talents && typeof parsed.talents === 'object' ? parsed.talents : {};
        state.metrics = Object.assign({ startedAt: Date.now(), gold: 0, exp: 0, rarity: {}, biome: {} }, parsed.metrics || {});
        state.metrics.rarity = state.metrics.rarity || {}; state.metrics.biome = state.metrics.biome || {};
        state.fishValue = parsed.fishValue && typeof parsed.fishValue === 'object' ? parsed.fishValue : {};
        state.shop = normalizeShop(parsed.shop);
        state.baitAuto = normalizeBaitAuto(parsed.baitAuto);
        state.autoSell = Object.assign({ on: false, maxRarity: 'fine' }, parsed.autoSell || {});
        state.activities = Object.assign(newState().activities, parsed.activities || {});
        state.history = Object.assign({ best: null, catches: [], offline: null, collectionReward: {} }, parsed.history || {});
        state.history.catches = Array.isArray(state.history.catches) ? state.history.catches : []; state.history.collectionReward = state.history.collectionReward || {};
        state.tally = Object.assign(newTally(), parsed.tally || {});
        state.tally.weatherCasts = (parsed.tally && parsed.tally.weatherCasts) || {};
        state.tally.baitCasts = (parsed.tally && parsed.tally.baitCasts) || {};
        state.tally.biomeCasts = (parsed.tally && parsed.tally.biomeCasts) || {};
        noteLogin();
        return true;
      }
    } catch (e) { /* 存档损坏则新建 */ }
    state = newState();
    noteLogin();
    return false;
  }

  // 登录天数（对应原版 player_stats.login_days）
  function noteLogin() {
    const today = chinaDate();
    const t = state.tally;
    if (t.lastDay === today) return;
    t.lastDay = today;
    t.loginDays = (t.loginDays || 0) + 1;
  }

  function save() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch (e) { /* 隐私模式忽略 */ }
  }

  // ---------- 属性 ----------
  function rodStats(s) {
    const def = rodById.get(s.rod);
    const lv = (s.rods[s.rod] && s.rods[s.rod].level) || 1;
    const out = { strength: 0, intelligence: 0, luck: 0, endurance: 0 };
    if (def) for (const [k, v] of Object.entries(def.per)) out[k] = v * lv;
    return out;
  }

  function stats() {
    const rs = rodStats(state);
    const gs = { strength: 0, intelligence: 0, luck: 0, endurance: 0 };
    for (const [slot, gid] of Object.entries(state.equipped)) {
      if (!gid) continue;
      const g = state.gear.find((x) => x.id === gid);
      if (!g) continue;
      const eff = gearStatsAtLevel(g.stats, g.level);
      for (const s of GEAR_STATS) gs[s] += eff[s];
    }
    const total = {};
    for (const s of GEAR_STATS) total[s] = state.base[s] + rs[s] + gs[s];
    return { base: state.base, rod: rs, gear: gs, total };
  }

  function effectiveStats() {
    const t = stats().total;
    const b = activeBuffs();
    const setCount = Object.values(state.equipped).filter(Boolean).length;
    return {
      strength: Math.floor(Math.max(0, t.strength + (setCount >= 4 ? 8 : 0)) * (1 + b.strengthBp / 10000)),
      intelligence: Math.floor(Math.max(0, t.intelligence + (setCount >= 6 ? 8 : 0))),
      luck: Math.floor(Math.max(0, t.luck + (setCount >= 2 ? 8 : 0)) * (1 + b.luckBp / 10000)),
      endurance: Math.floor(Math.max(0, t.endurance)),
    };
  }

  // ---------- 专精 ----------
  function masteryNode(biomeId) {
    if (!state.mastery[biomeId]) {
      state.mastery[biomeId] = {};
      for (const r of MASTERY_RARITIES) state.mastery[biomeId][r] = { lv: 0, prog: 0 };
    }
    for (const r of MASTERY_RARITIES) if (!state.mastery[biomeId][r]) state.mastery[biomeId][r] = { lv: 0, prog: 0 };
    return state.mastery[biomeId];
  }

  function masteryRequired(rarity, levelIndex) {
    const base = MASTERY_BASE[rarity] || 2500;
    const lv = Math.max(0, Math.floor(levelIndex));
    if (rarity === 'arcane') return Math.min(7, Math.max(1, Math.round(base * Math.pow(1.2, lv))));
    return Math.min(1e12, Math.max(1, Math.ceil(base * Math.pow(1.2, lv) - 1e-9)));
  }

  function masteryTargetFish(biomeId, rarity, levelIndex) {
    const pool = fishPool.get(biomeId + ':' + rarity) || [];
    if (!pool.length) return null;
    return pool[levelIndex % pool.length];
  }

  function masteryBonus(biomeId) {
    const node = masteryNode(biomeId);
    let xpBp = 0; let goldBp = 0; let minLevel = Infinity;
    for (const r of MASTERY_RARITIES) {
      const bp = (r === 'mythic' || r === 'exotic' || r === 'arcane') ? 100 : 50;
      xpBp += node[r].lv * bp;
      goldBp += node[r].lv * bp;
      minLevel = Math.min(minLevel, node[r].lv);
    }
    return { xpBp, goldBp, level: Number.isFinite(minLevel) ? minLevel : 0 };
  }

  function addMasteryProgress(fishDef, qty) {
    const node = masteryNode(fishDef.b);
    const rarity = fishDef.r;
    const entry = node[rarity];
    const target = masteryTargetFish(fishDef.b, rarity, entry.lv);
    if (!target || target.id !== fishDef.id) return null;
    entry.prog += qty;
    let completed = 0;
    let need = masteryRequired(rarity, entry.lv);
    while (entry.prog >= need && entry.lv < 60) {
      entry.prog -= need;
      entry.lv += 1;
      completed += 1;
      need = masteryRequired(rarity, entry.lv);
    }
    return completed ? { rarity, completed, lv: entry.lv } : null;
  }

  // ---------- 抛竿 ----------
  function currentWeather(nowMs) {
    return weatherFor(state.biome, nowMs || Date.now());
  }

  function rollCast(nowMs) {
    const s = state;
    const biome = biomeById.get(s.biome);
    if (!biome) return null;
    const { weather } = weatherFor(s.biome, nowMs);
    const rodDef = rodById.get(s.rod);
    let bait = baitById.get(s.bait) || baitById.get('bait_basic');
    let baitCost = 0;
    let baitFallback = null;
    let baitAutoRefill = null;

    if (bait && !bait.unlimited) {
      const bag = s.baits[bait.id] || { qty: 0, auto: false, autoQty: 100 };
      // 全局自动补饵优先；未开启时才看该鱼饵自己的开关
      const gAuto = s.baitAuto || { on: false, qty: 100 };
      const refillOn = gAuto.on || bag.auto;
      const refillQty = Math.max(1, (gAuto.on ? gAuto.qty : bag.autoQty) || 100);
      if (bag.qty > 0) {
        bag.qty -= 1;
        s.baits[bait.id] = bag;
        baitCost = bait.price;
      } else if (refillOn) {
        const qty = refillQty;
        const cost = bait.price * qty;
        if (s.gold >= cost) {
          s.gold -= cost;
          bag.qty = qty - 1;
          s.baits[bait.id] = bag;
          baitCost = bait.price;
          baitAutoRefill = { baitId: bait.id, qty };
        }
      }
      if (baitCost === 0 && !baitAutoRefill) {
        const from = bait.id;
        s.bait = 'bait_basic';
        bait = baitById.get('bait_basic');
        baitFallback = { from, to: 'bait_basic' };
      }
    }

    const eff = effectiveStats();
    const gearRodMult = rodDef && rodDef.gearMult ? rodDef.gearMult : 1;
    const chestRodMult = rodDef && rodDef.chestMult ? rodDef.chestMult : 1;

    const category = rollCategory({
      allowsRelic: Boolean(bait.relic),
      allowsGear: Boolean(bait.gear),
      allowsChest: Boolean(bait.chest),
      gearRodMultiplier: gearRodMult,
      chestRodMultiplier: chestRodMult,
      weatherGearMultiplier: weather.gearCat,
      weatherRelicMultiplier: weather.relicCat,
    });

    let rarity = rollRarity({
      minRarityIndex: bait.min,
      maxRarityIndex: bait.max,
      selectedLuck: eff.luck,
      baitLuck: bait.luck,
      baitMultipliers: bait.mult,
      weatherMultipliers: weather.rarity,
    });

    // 稀有鱼硬保底
    const pityInfo = computeRareFishHardPity({ selectedLuck: eff.luck, bait, weather });
    let forced = null;
    if (pityInfo.arcaneHardPityCasts !== null && s.pity.arCur + 1 >= pityInfo.arcaneHardPityCasts && (fishPool.get(s.biome + ':arcane') || []).length) {
      forced = 'arcane'; rarity = 'arcane';
    } else if (pityInfo.exoticHardPityCasts !== null && s.pity.exCur + 1 >= pityInfo.exoticHardPityCasts && (fishPool.get(s.biome + ':exotic') || []).length) {
      forced = 'exotic'; rarity = 'exotic';
    }

    const result = {
      kind: forced ? 'fish' : category,
      rarity,
      gold: 0, exp: 0, quantity: 0,
      fish: null, relics: 0, chests: 0, chestMult: 0,
      gear: null, baitCost, baitFallback, baitAutoRefill,
      biomeId: s.biome, weatherId: weather.id, at: nowMs,
      baitId: bait ? bait.id : null,
      forcedPity: forced, mastery: null,
    };

    if (result.kind === 'fish') {
      const pool = fishPool.get(s.biome + ':' + rarity) || [];
      if (!pool.length) return null;
      const fish = pick(pool);
      result.fish = fish;
      const maxQty = maximumFishQuantity(rarity, eff.strength);
      result.quantity = 1 + Math.floor(rand() * maxQty);
      result.titanUnits = titanUnitsFor(rarity, eff.strength);
      result.unitSell = titanUnitSellPrice(fish.p, result.titanUnits);
    } else if (result.kind === 'relic') {
      result.relics = 6 + Math.floor(rand() * 7);
      result.quantity = result.relics;
    } else if (result.kind === 'chest') {
      result.chests = 1;
      result.chestMult = 20 + Math.floor(rand() * 31);
    } else if (result.kind === 'gear') {
      const rarityIndex = RARITY_ORDER.indexOf(rarity);
      const tpl = pick(GEAR_TEMPLATES);
      const quality = Math.floor(rand() * 101);
      result.gear = {
        id: 'g' + (s.gearSeq++),
        templateId: tpl.id,
        name: tpl.name,
        slot: tpl.slot,
        rarity,
        quality,
        stars: qualityStarsFor(quality),
        stats: rollGearStats(tpl.id, quality, rarity),
        level: 0,
        biomeId: s.biome,
        at: Date.now(),
      };
      result.quantity = 1;
    }

    // 金币（含专精天赋的直接金币加成；金风时额外吃「金风感知」）
    const tb = talentBonuses();
    const isGilded = Boolean(weather.goldBonus);
    const enduranceGoldBonus = Math.floor(Math.max(0, eff.endurance) / 150) * 5;
    const intelligenceGoldBonus = Math.floor(Math.max(0, eff.intelligence) / 150) * 5;
    const wGoldMin = weather.goldBonus ? weather.goldBonus[0] : 0;
    const wGoldMax = weather.goldBonus ? weather.goldBonus[1] : 0;
    const gMin = Math.floor(biome.goldMin * biome.mult) + enduranceGoldBonus + wGoldMin +
      tb.goldMin + (isGilded ? tb.gildedMin : 0);
    const gMax = Math.floor(biome.goldMax * biome.mult) + intelligenceGoldBonus + wGoldMax +
      tb.goldMax + (isGilded ? tb.gildedMax : 0);
    let gold = Math.floor(rand() * (Math.max(gMin, gMax) - gMin + 1)) + gMin;
    const mBonus = masteryBonus(s.biome);
    gold = Math.floor(gold * (1 + mBonus.goldBp / 10000));
    if (result.chestMult > 0) gold = Math.floor(gold * result.chestMult);
    result.gold = gold;

    // 经验
    const intelMult = 1 + Math.min(10, Math.max(0, eff.intelligence) / 100);
    const xpMult = 1 + mBonus.xpBp / 10000 + tb.xpBp / 10000 + activeBuffs(nowMs).expBp / 10000;
    result.exp = Math.floor(
      (6.5 + rand() * 0.5) *
      levelMultiplier(s.level) *
      (RARITY_XP_MULT[rarity] || 1.05) *
      xpMult *
      weather.xp *
      intelMult,
    );

    // 保底计数
    if (result.kind === 'fish' && rarity === 'exotic') s.pity.exCur = 0;
    else { s.pity.exCur += 1; if (s.pity.exCur > s.pity.exMax) s.pity.exMax = s.pity.exCur; }
    if (result.kind === 'fish' && rarity === 'arcane') s.pity.arCur = 0;
    else { s.pity.arCur += 1; if (s.pity.arCur > s.pity.arMax) s.pity.arMax = s.pity.arCur; }

    return result;
  }

  function applyResult(r) {
    const s = state;
    const t = s.tally;
    s.gold += r.gold;
    s.exp += r.exp;
    const met = s.metrics || (s.metrics = { startedAt: Date.now(), gold: 0, exp: 0, rarity: {}, biome: {} });
    met.gold += r.gold || 0; met.exp += r.exp || 0;
    if (r.biomeId) met.biome[r.biomeId] = (met.biome[r.biomeId] || 0) + (r.fish ? r.quantity : 0);
    s.casts += 1;
    s.totalRelicDrops += r.relics > 0 ? 1 : 0;
    s.relics += r.relics;
    t.relicsTotal += r.relics;
    s.totalChests += r.chests;
    t.chestsOpened += r.chests;

    // 抛竿计数（成就 / 任务用）
    if (r.mode === 'offline') t.offlineCasts += 1; else t.onlineCasts += 1;
    if (r.weatherId) t.weatherCasts[r.weatherId] = (t.weatherCasts[r.weatherId] || 0) + 1;
    if (r.biomeId) t.biomeCasts[r.biomeId] = (t.biomeCasts[r.biomeId] || 0) + 1;
    if (r.baitId) t.baitCasts[r.baitId] = (t.baitCasts[r.baitId] || 0) + 1;

    if (r.fish) {
      const f = r.fish;
      const prevQty = s.fish[f.id] || 0;
      const prevValue = s.fishValue[f.id];
      // 旧存档没有累计价值时，用基础单价补齐已有库存
      const base = prevValue == null ? f.p * prevQty : prevValue;
      s.fish[f.id] = prevQty + r.quantity;
      s.fishValue[f.id] = base + (r.unitSell || f.p) * r.quantity;
      s.codex[f.id] = (s.codex[f.id] || 0) + r.quantity;
      s.totalFish += r.quantity;
      met.rarity[f.r] = (met.rarity[f.r] || 0) + r.quantity;
      s.history.catches.unshift({ id: f.id, name: f.n, rarity: f.r, biomeId: f.b, qty: r.quantity, gold: r.gold, at: Date.now() });
      s.history.catches = s.history.catches.slice(0, 60);
      const auto = s.autoSell || {};
      if (auto.on && RI(f.r) <= RI(auto.maxRarity || 'fine')) {
        const sellGold = (r.unitSell || f.p) * r.quantity;
        s.fish[f.id] = Math.max(0, s.fish[f.id] - r.quantity);
        s.fishValue[f.id] = Math.max(0, s.fishValue[f.id] - sellGold);
        s.gold += sellGold; t.npcSold += r.quantity; met.gold += sellGold;
        r.gold += sellGold; r.autoSold = sellGold;
      }
      const all = fishByBiome.get(f.b) || [];
      if (all.length && all.every(x => s.codex[x.id] > 0) && !s.history.collectionReward[f.b]) { s.history.collectionReward[f.b] = true; s.relics += 100; r.collectionReward = 100; }
      const a = s.activities || (s.activities = newState().activities);
      const dayKey = today(); const weekKey = weekStartInfo().key;
      if (a.day !== dayKey) { a.day = dayKey; a.bounty = 0; a.bountyDone = false; }
      if (a.week !== weekKey) { a.week = weekKey; a.seasonFish = 0; a.seasonDone = false; }
      const bountyId = D.fish[hashSeed(dayKey) % D.fish.length].id;
      if (f.id === bountyId && !a.bountyDone) { a.bounty += r.quantity; if (a.bounty >= 10) { a.bountyDone = true; s.relics += 40; r.bountyReward = 40; } }
      if (a.commissionBiome !== f.b) { a.commissionBiome = f.b; a.commission = 0; a.commissionDone = false; }
      if (!a.commissionDone) { a.commission += r.quantity; if (a.commission >= 100) { a.commissionDone = true; s.relics += 60; r.commissionReward = 60; } }
      if (!a.seasonDone) { a.seasonFish += r.quantity; if (a.seasonFish >= 500) { a.seasonDone = true; s.fragments += 12; r.seasonReward = 12; } }
      if (rand() < 0.008) { s.fragments += 1; r.bottleReward = 1; }
      a.streak += 1; a.bestStreak = Math.max(a.bestStreak || 0, a.streak);
      if (a.streak % 20 === 0) { s.gold += 1000; r.streakReward = 1000; }
      const m = addMasteryProgress(f, r.quantity);
      if (m) r.mastery = m;
      if (f.r === 'legendary') t.firstLegendary = 1;
      if (f.r === 'mythic') t.firstMythic = 1;
      if (f.r === 'exotic') t.firstExotic = 1;
      if (f.r === 'arcane') t.firstArcane = 1;
      if (!s.history.best || RARITY_ORDER.indexOf(f.r) > RARITY_ORDER.indexOf(s.history.best.rarity)) {
        s.history.best = { id: f.id, name: f.n, rarity: f.r, at: Date.now() };
      }
    }
    if (r.gear) {
      s.gear.push(r.gear);
      s.totalGear += 1;
      // 自动装备：槽位空且属性更好时提示（不自动替换，保留玩家决策）
    }
    if (!r.fish) { const a = s.activities || (s.activities = newState().activities); a.streak = 0; }
    // 升级
    let ups = 0;
    while (s.level < MAX_LEVEL && s.exp >= LEVEL_EXP(s.level)) {
      s.exp -= LEVEL_EXP(s.level);
      s.level += 1;
      ups += 1;
    }
    if (s.level >= MAX_LEVEL) s.exp = 0;
    if (ups > 0) {
      s.unspent += ups * 3;
      r.levelUps = ups;
    }
  }

  // ================= 时间周期（services/quests.ts periodInfoFor）=================
  function chinaDate(nowMs) {
    const d = new Date((nowMs || Date.now()) + 8 * 3600 * 1000);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
  }

  function periodInfoFor(period, nowMs) {
    const china = new Date((nowMs || Date.now()) + 8 * 3600 * 1000);
    const p = (n) => String(n).padStart(2, '0');
    const today = `${china.getUTCFullYear()}-${p(china.getUTCMonth() + 1)}-${p(china.getUTCDate())}`;
    if (period === 'daily') {
      return { key: today, endsAt: Date.UTC(china.getUTCFullYear(), china.getUTCMonth(), china.getUTCDate() + 1, 0, 0, 0) - 8 * 3600 * 1000 };
    }
    if (period === 'weekly') {
      const monday = new Date(Date.UTC(china.getUTCFullYear(), china.getUTCMonth(), china.getUTCDate() - ((china.getUTCDay() + 6) % 7), 0, 0, 0) - 8 * 3600 * 1000);
      return { key: monday.toISOString().slice(0, 10), endsAt: monday.getTime() + 7 * 24 * 3600 * 1000 };
    }
    return { key: today.slice(0, 7), endsAt: Date.UTC(china.getUTCFullYear(), china.getUTCMonth() + 1, 1, 0, 0, 0) - 8 * 3600 * 1000 };
  }

  function activePeriodKeys(nowMs) {
    return {
      daily: periodInfoFor('daily', nowMs).key,
      weekly: periodInfoFor('weekly', nowMs).key,
      monthly: periodInfoFor('monthly', nowMs).key,
    };
  }

  // ================= 任务 =================
  function unlockedSet() {
    const set = new Set(['b_001']);
    for (const [id, on] of Object.entries(state.unlocked)) if (on) set.add(id);
    return set;
  }

  function questSig(q) {
    return [q.obj, q.biome || '', q.weather || '', q.bait || '', q.rarity || '', q.mode || ''].join('|');
  }

  function buildQuestPool(period, unlocked) {
    const t = QUEST_TARGETS[period];
    const rel = QUEST_REWARD_RELICS[period];
    const nf = (n) => n.toLocaleString('en-US');
    const pool = [];
    const add = (obj, desc, target, extra) => {
      pool.push(Object.assign({
        obj, desc, target, rel, cat: QUEST_CATEGORY[obj] || 'fishing',
        biome: null, weather: null, bait: null, rarity: null, mode: null,
      }, extra || {}));
    };

    add('casts_total', `结算 ${nf(t.castsTotal)} 次抛竿`, t.castsTotal);
    add('casts_in_mode', `以在线模式结算 ${nf(t.castsOnline)} 次抛竿`, t.castsOnline, { mode: 'online' });
    add('casts_in_mode', `以离线模式结算 ${nf(t.castsOffline)} 次抛竿`, t.castsOffline, { mode: 'offline' });
    add('fish_total', `收获 ${nf(t.fishTotal)} 条鱼`, t.fishTotal);
    add('paid_bait_used', `使用付费鱼饵结算 ${nf(t.paidBaitCasts)} 次抛竿`, t.paidBaitCasts);
    add('fish_with_paid_bait', `使用付费鱼饵收获 ${nf(t.paidBaitFish)} 条鱼`, t.paidBaitFish);
    add('chests_found', `钓获 ${nf(t.chests)} 个金币宝箱`, t.chests);
    add('gear_found', `钓获 ${nf(t.gear)} 件装备`, t.gear);

    // 天气任务：解锁非起始图后才会出现金风；日任务不抽枯潮（与原版一致）
    const hasNonStarter = [...unlocked].some((id) => id !== 'b_001');
    const weatherIds = ['clear', 'rain', 'gale', 'mist', 'heatwave', 'tempest'];
    if (hasNonStarter) {
      weatherIds.push('gilded_current');
      if (period !== 'daily') weatherIds.push('wither_tide');
    }
    for (const wId of weatherIds) {
      const w = weatherById.get(wId);
      add('casts_in_weather', `在${w ? w.name : wId}中结算 ${nf(t.weatherCasts)} 次抛竿`, t.weatherCasts, { weather: wId });
    }

    // 地图任务：已解锁的每张图各一条
    let biomeList = [...unlocked].filter((b) => biomeById.has(b));
    if (!biomeList.length) biomeList = ['b_001'];
    for (const bId of biomeList) {
      const b = biomeById.get(bId);
      add('fish_in_biome', `在${b ? b.name : bId}收获 ${nf(t.fishBiome)} 条鱼`, t.fishBiome, { biome: bId });
    }

    for (const [rar, target] of Object.entries(t.rarity)) {
      add('fish_rarity_at_least', `收获 ${nf(target)} 条${RARITY_NAME[rar]}及以上鱼获`, target, { rarity: rar });
    }

    for (const [tier, bn] of Object.entries(BAIT_TIER_NAME)) {
      add('fish_with_specific_bait', `使用${bn}收获 ${nf(t.bait)} 条鱼`, t.bait, { bait: 'bait_' + tier });
    }

    return pool;
  }

  function shuffle(arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = out[i]; out[i] = out[j]; out[j] = tmp;
    }
    return out;
  }

  // 三轮挑选：先保证 objectiveType 不重复，再补足，最后放宽到只去重签名
  function pickDistinctQuests(period, unlocked, count, keptSigs, avoidSigs) {
    if (count <= 0) return [];
    const pool = shuffle(buildQuestPool(period, unlocked));
    const picked = [];
    const chosen = new Set(keptSigs);
    const usedTypes = new Set();
    const pass = (strictType) => {
      for (const cand of pool) {
        if (picked.length >= count) return;
        const sig = questSig(cand);
        if (chosen.has(sig) || avoidSigs.has(sig)) continue;
        if (strictType && usedTypes.has(cand.obj)) continue;
        picked.push(cand);
        chosen.add(sig);
        usedTypes.add(cand.obj);
      }
    };
    pass(true); pass(false);
    for (const cand of pool) {
      if (picked.length >= count) break;
      const sig = questSig(cand);
      if (chosen.has(sig)) continue;
      picked.push(cand);
      chosen.add(sig);
    }
    return picked;
  }

  function ensureQuests(nowMs) {
    const s = state;
    const unlocked = unlockedSet();
    for (const period of QUEST_PERIODS) {
      const info = periodInfoFor(period, nowMs);
      const cur = s.quests[period];
      if (cur && cur.key === info.key && Array.isArray(cur.tasks) && cur.tasks.length) continue;
      const chosen = pickDistinctQuests(period, unlocked, QUEST_SLOTS, new Set(), new Set());
      s.quests[period] = {
        key: info.key,
        tasks: chosen.map((q, i) => ({
          slot: i + 1, obj: q.obj, desc: q.desc, target: q.target, rel: q.rel, cat: q.cat,
          biome: q.biome, weather: q.weather, bait: q.bait, rarity: q.rarity, mode: q.mode,
          prog: 0, status: 'in_progress',
        })),
      };
    }
  }

  // 一批结算结果 → 各周期任务进度（对应 updateQuestProgressTx）
  function progressQuests(results) {
    const s = state;
    if (!results.length) return { gotRelics: 0, done: [] };
    ensureQuests(Date.now());
    const keys = activePeriodKeys(Date.now());

    const biomeFish = new Map();
    const baitFish = new Map();
    const rarityFish = new Map();
    const weatherCasts = new Map();
    const modeCasts = new Map();
    let paidBaitCasts = 0, paidBaitFish = 0, chestsFound = 0, gearFound = 0;

    for (const r of results) {
      if (r.weatherId) weatherCasts.set(r.weatherId, (weatherCasts.get(r.weatherId) || 0) + 1);
      if (r.mode) modeCasts.set(r.mode, (modeCasts.get(r.mode) || 0) + 1);
      const paid = Boolean(r.baitId && r.baitId !== 'bait_basic');
      if (paid) paidBaitCasts += 1;
      chestsFound += r.chests || 0;
      gearFound += r.gear ? 1 : 0;
      if (r.kind !== 'fish' || !r.fish) continue;
      const qty = r.quantity || 1;
      biomeFish.set(r.biomeId, (biomeFish.get(r.biomeId) || 0) + qty);
      rarityFish.set(r.rarity, (rarityFish.get(r.rarity) || 0) + qty);
      if (r.baitId) baitFish.set(r.baitId, (baitFish.get(r.baitId) || 0) + qty);
      if (paid) paidBaitFish += qty;
    }

    let gotRelics = 0;
    const done = [];
    for (const period of QUEST_PERIODS) {
      const bucket = s.quests[period];
      if (!bucket || bucket.key !== keys[period]) continue;
      for (const q of bucket.tasks) {
        if (q.status !== 'in_progress') continue;
        let delta = 0;
        switch (q.obj) {
          case 'casts_total': delta = results.length; break;
          case 'casts_in_mode': delta = q.mode ? (modeCasts.get(q.mode) || 0) : 0; break;
          case 'casts_in_weather': delta = q.weather ? (weatherCasts.get(q.weather) || 0) : 0; break;
          case 'fish_total': {
            let tot = 0; for (const v of rarityFish.values()) tot += v; delta = tot; break;
          }
          case 'fish_in_biome': delta = q.biome ? (biomeFish.get(q.biome) || 0) : 0; break;
          case 'fish_rarity_at_least': {
            const minIdx = RARITY_ORDER.indexOf(q.rarity || 'common');
            let tot = 0;
            for (const [rar, qty] of rarityFish) if (RARITY_ORDER.indexOf(rar) >= minIdx) tot += qty;
            delta = tot; break;
          }
          case 'fish_with_specific_bait': delta = q.bait ? (baitFish.get(q.bait) || 0) : 0; break;
          case 'paid_bait_used': delta = paidBaitCasts; break;
          case 'fish_with_paid_bait': delta = paidBaitFish; break;
          case 'chests_found': delta = chestsFound; break;
          case 'gear_found': delta = gearFound; break;
          default: delta = 0;
        }
        if (delta <= 0) continue;
        q.prog = Math.min(q.target, q.prog + delta);
        if (q.prog >= q.target) {
          q.status = 'claimed';
          q.at = Date.now();
          gotRelics += q.rel;
          done.push({ period, desc: q.desc, rel: q.rel });
        }
      }
    }
    if (gotRelics > 0) s.relics += gotRelics;
    return { gotRelics, done };
  }

  function rerollQuests(period) {
    const s = state;
    if (!QUEST_PERIODS.includes(period)) return { ok: false, msg: '没有这个任务周期。' };
    const info = periodInfoFor(period, Date.now());
    const bucket = s.quests[period];
    if (!bucket || bucket.key !== info.key) return { ok: false, msg: '当前没有可重随的任务。' };
    const todo = bucket.tasks.filter((q) => q.status === 'in_progress');
    if (!todo.length) return { ok: false, msg: '本周期任务已全部完成，无法重随。' };
    if (s.gold < QUEST_REROLL_COST) return { ok: false, msg: `金币不足，重随需要 ${fmt(QUEST_REROLL_COST)} 金。` };

    const kept = new Set(bucket.tasks.filter((q) => q.status !== 'in_progress').map(questSig));
    const avoid = new Set(todo.map(questSig));
    const repl = pickDistinctQuests(period, unlockedSet(), todo.length, kept, avoid);
    if (repl.length < todo.length) return { ok: false, msg: '可用任务模板不足，无法重随。' };

    s.gold -= QUEST_REROLL_COST;
    todo.forEach((q, i) => {
      const r = repl[i];
      q.obj = r.obj; q.desc = r.desc; q.target = r.target; q.rel = r.rel; q.cat = r.cat;
      q.biome = r.biome; q.weather = r.weather; q.bait = r.bait; q.rarity = r.rarity; q.mode = r.mode;
      q.prog = 0; q.status = 'in_progress'; delete q.at;
    });
    save();
    return { ok: true, msg: `已重随 ${todo.length} 个任务，花费 ${fmt(QUEST_REROLL_COST)} 金。` };
  }

  function questsPublic() {
    ensureQuests(Date.now());
    const out = {};
    for (const period of QUEST_PERIODS) {
      const info = periodInfoFor(period, Date.now());
      const b = state.quests[period];
      const tasks = b && b.key === info.key ? b.tasks : [];
      out[period] = {
        key: info.key,
        endsAt: info.endsAt,
        cost: QUEST_REROLL_COST,
        completed: tasks.filter((t) => t.status !== 'in_progress').length,
        total: tasks.length,
        tasks: tasks.map((t) => Object.assign({}, t)),
      };
    }
    return out;
  }

  // ================= 成就 + 称号 =================
  const ACH_LIST = (D.achievements || []).filter((a) => !ACH_BLOCKED.test(a.id) && !ACH_BLOCKED_IDS.has(a.id));
  const ACH_BY_ID = new Map(ACH_LIST.map((a) => [a.id, a]));
  const TITLE_BY_ID = new Map((D.titles || []).map((t) => [t.id, t]));

  function discoveredTotal() {
    let n = 0;
    for (const id of Object.keys(state.codex)) if (state.codex[id] > 0) n += 1;
    return n;
  }

  function discoveredByBiome(biomeId) {
    let n = 0;
    for (const f of fishByBiome.get(biomeId) || []) if ((state.codex[f.id] || 0) > 0) n += 1;
    return n;
  }

  function masteryTotalLevels() {
    let n = 0;
    for (const node of Object.values(state.mastery)) {
      for (const r of MASTERY_RARITIES) n += (node[r] && node[r].lv) || 0;
    }
    return n;
  }

  function rodTotalLevels() {
    let n = 0;
    for (const owned of Object.values(state.rods)) n += Math.max(0, (owned.level || 1) - 1);
    return n;
  }

  // 对应 services/achievements.ts computeValue
  function achValue(id) {
    const s = state;
    const t = s.tally;
    let m;
    if ((m = /^casts_(\d+)$/.exec(id))) return s.casts;
    if ((m = /^level_(\d+)$/.exec(id))) return s.level;
    if ((m = /^fish_(\d+)$/.exec(id))) return s.totalFish;
    if ((m = /^login_days_(\d+)$/.exec(id))) return t.loginDays;
    if ((m = /^discover_(\d+)$/.exec(id))) return discoveredTotal();
    if ((m = /^npc_sell_(\d+)$/.exec(id))) return t.npcSold;
    if ((m = /^online_casts_(\d+)$/.exec(id))) return t.onlineCasts;
    if ((m = /^offline_casts_(\d+)$/.exec(id))) return t.offlineCasts;
    if ((m = /^fishing_relics_(\d+)$/.exec(id))) return t.relicsTotal;
    if ((m = /^chests_dropped_(\d+)$/.exec(id))) return s.totalChests;
    if ((m = /^gear_dropped_(\d+)$/.exec(id))) return s.totalGear;
    if ((m = /^chests_opened_(\d+)$/.exec(id))) return t.chestsOpened;
    if ((m = /^gear_upgrade_(\d+)$/.exec(id))) return t.gearUpgrades;
    if ((m = /^mastery_(\d+)$/.exec(id))) return masteryTotalLevels();
    if ((m = /^rod_level_(\d+)$/.exec(id))) return rodTotalLevels();
    if ((m = /^biomes_(\d+)$/.exec(id))) return Object.keys(s.unlocked).filter((k) => s.unlocked[k]).length;
    if ((m = /^weather_(\w+)_casts_(\d+)$/.exec(id))) return t.weatherCasts[m[1]] || 0;
    if ((m = /^bait_(\w+)_casts_(\d+)$/.exec(id))) return t.baitCasts['bait_' + m[1].replace('_', '')] || 0;
    if ((m = /^biome_b_(\d+)_casts_(\d+)$/.exec(id))) return t.biomeCasts['b_' + m[1]] || 0;
    if ((m = /^biome_b_(\d+)_collection_(\d+)$/.exec(id))) return discoveredByBiome('b_' + m[1]);
    if ((m = /^first_(legendary|mythic|exotic|arcane)$/.exec(id))) {
      const key = 'first' + m[1][0].toUpperCase() + m[1].slice(1);
      return t[key] || 0;
    }
    switch (id) {
      case 'capital_has_entered': return 1;
      case 'add_chicken_leg': return t.loginDays > 0 ? 1 : 0;
      case 'angel_round_arrived': return 0;
      case 'worldline_maintainer': return t.rodLevelsGained > 0 ? 1 : 0;
      case 'powering_with_love': return t.loginDays >= 7 ? 1 : 0;
      case 'lucky_emperors_wish': return Object.keys(s.fish).some((k) => s.fish[k] > 0) ? 1 : 0;
      case 'pioneer_glory': return 1;
      case 'moonfall_complete': return discoveredByBiome('b_001') >= (fishByBiome.get('b_001') || []).length ? 1 : 0;
      case 'all_biomes_complete': {
        for (const [bid, arr] of fishByBiome) if (discoveredByBiome(bid) < arr.length) return 0;
        return 1;
      }
      default: return 0;
    }
  }

  function syncAchievements() {
    for (const def of ACH_LIST) {
      const rec = state.ach[def.id] || (state.ach[def.id] = { p: 0, st: 'in_progress' });
      if (rec.st === 'claimed') continue;
      const v = achValue(def.id);
      const p = Math.min(v, def.th);
      if (p > rec.p) rec.p = p;
      if (v >= def.th) rec.st = 'claimable';
    }
  }

  function achievementsPublic() {
    syncAchievements();
    const list = ACH_LIST.map((d) => {
      const rec = state.ach[d.id] || { p: 0, st: 'in_progress' };
      return {
        id: d.id, cat: d.cat, name: d.name, desc: d.desc, th: d.th, rel: d.rel,
        title: d.title ? (TITLE_BY_ID.get(d.title) || null) : null,
        series: d.series, step: d.step, steps: d.steps,
        p: rec.p, st: rec.st,
      };
    });
    return {
      list,
      claimed: list.filter((a) => a.st === 'claimed').length,
      claimable: list.filter((a) => a.st === 'claimable').length,
      total: list.length,
    };
  }

  function claimAchievement(id) {
    syncAchievements();
    const rec = state.ach[id];
    const def = ACH_BY_ID.get(id);
    if (!def) return { ok: false, msg: '成就不存在。' };
    if (!rec || rec.st === 'claimed') return { ok: false, msg: '该成就已经领取过了。' };
    if (rec.st !== 'claimable') return { ok: false, msg: '该成就还没达成。' };
    rec.st = 'claimed';
    rec.at = Date.now();
    if (def.rel > 0) state.relics += def.rel;
    save();
    return { ok: true, msg: `达成「${def.name}」${def.rel > 0 ? ' +' + fmt(def.rel) + ' 遗物' : ''}` };
  }

  function claimAllAchievements() {
    syncAchievements();
    let relics = 0, n = 0;
    for (const def of ACH_LIST) {
      const rec = state.ach[def.id];
      if (!rec || rec.st !== 'claimable') continue;
      rec.st = 'claimed';
      rec.at = Date.now();
      relics += def.rel;
      n += 1;
    }
    if (!n) return { ok: false, msg: '没有可领取的成就。' };
    state.relics += relics;
    save();
    return { ok: true, msg: `领取 ${n} 个成就${relics > 0 ? '，+' + fmt(relics) + ' 遗物' : ''}` };
  }

  function ownedTitles() {
    const out = [];
    for (const def of ACH_LIST) {
      if (!def.title) continue;
      const rec = state.ach[def.id];
      if (!rec || rec.st !== 'claimed') continue;
      const t = TITLE_BY_ID.get(def.title);
      if (t && !out.some((x) => x.id === t.id)) out.push(Object.assign({ from: def.name }, t));
    }
    return out;
  }

  function equipTitle(id) {
    if (id === null) { state.title = null; save(); return { ok: true, msg: '已取下称号。' }; }
    if (!ownedTitles().some((t) => t.id === id)) return { ok: false, msg: '还没有这个称号。' };
    state.title = id;
    save();
    return { ok: true, msg: '已佩戴称号。' };
  }

  // ================= 专精天赋 =================
  function talentCostFor(rank) {
    let total = 0;
    for (let r = 1; r <= rank; r += 1) total += r <= 2 ? 1 : r <= 5 ? 2 : 3;
    return total;
  }

  function talentState() {
    const earned = masteryTotalLevels();
    let spent = 0;
    for (const rank of Object.values(state.talents)) spent += talentCostFor(rank || 0);
    const available = Math.max(0, earned - spent);
    const list = TALENTS.map((t) => {
      const rank = state.talents[t.id] || 0;
      const step = Math.max(1, talentCostFor(rank + 1) - talentCostFor(rank));
      const preOk = !t.pre || (state.talents[t.pre] || 0) >= Math.max(t.preRank || 1, rank + 1);
      return {
        id: t.id, name: t.name, desc: t.desc, rank, max: t.max, per: t.per, unit: t.unit,
        pre: t.pre || null, preName: t.pre ? (TALENT_MAP.get(t.pre) || {}).name : null,
        cost: step,
        maxed: rank >= t.max,
        canUp: rank < t.max && preOk && available >= step,
        blocked: rank >= t.max ? 'max' : !preOk ? 'pre' : available < step ? 'points' : null,
      };
    });
    return { earned, spent, available, list, resetGold: TALENT_RESET_GOLD, resetRelics: TALENT_RESET_RELICS };
  }

  function upgradeTalent(id) {
    const def = TALENT_MAP.get(id);
    if (!def) return { ok: false, msg: '天赋不存在。' };
    const rank = state.talents[id] || 0;
    if (rank >= def.max) return { ok: false, msg: '该天赋已满级。' };
    if (def.pre) {
      const pr = state.talents[def.pre] || 0;
      if (pr < Math.max(def.preRank || 1, rank + 1)) return { ok: false, msg: '前置天赋等级不足，先把前置升到同级。' };
    }
    const step = Math.max(1, talentCostFor(rank + 1) - talentCostFor(rank));
    const { available } = talentState();
    if (available < step) return { ok: false, msg: `可用专精点不足（还差 ${step - available} 点）。` };
    state.talents[id] = rank + 1;
    save();
    return { ok: true, msg: `${def.name} 升到 Lv${rank + 1}` };
  }

  function resetTalents() {
    const total = Object.values(state.talents).reduce((a, b) => a + (b || 0), 0);
    if (total <= 0) return { ok: false, msg: '当前没有可重置的天赋。' };
    if (state.gold < TALENT_RESET_GOLD || state.relics < TALENT_RESET_RELICS) {
      return { ok: false, msg: `重置需要 ${fmt(TALENT_RESET_GOLD)} 金 + ${fmt(TALENT_RESET_RELICS)} 遗物。` };
    }
    state.gold -= TALENT_RESET_GOLD;
    state.relics -= TALENT_RESET_RELICS;
    state.talents = {};
    save();
    return { ok: true, msg: `已重置 ${total} 级天赋。` };
  }

  // 天赋带来的加成（对应 computeTalentAndArtifactBonuses 中的天赋部分）
  function talentBonuses() {
    const r = (id) => Math.max(0, state.talents[id] || 0);
    return {
      xpBp: r('seasoned_angler') * 500,
      goldMin: r('steady_income_ii') * 50,
      goldMax: r('steady_income_i') * 100,
      gildedMin: r('gilded_instinct_ii') * 100,
      gildedMax: r('gilded_instinct_i') * 300,
    };
  }

  // 泰坦鱼：传说及以上按力量放大单价
  function titanUnitsFor(rarity, strength) {
    if (!TITAN_RARITIES.has(rarity)) return TITAN_SCALE;
    const str = Math.floor(Math.max(0, strength || 0));
    if (str <= 0) return TITAN_SCALE;
    return TITAN_SCALE + str * TITAN_UNITS_PER_STRENGTH;
  }

  function titanUnitSellPrice(basePrice, units) {
    const base = Math.max(0, Math.floor(basePrice));
    const u = Math.max(TITAN_SCALE, Math.floor(units));
    return Math.max(base, Math.round((base * u) / TITAN_SCALE));
  }

  // ---------- 一轮钓鱼 ----------
  function startRun() {
    if (state.run) return { ok: false, msg: '已经在水边了。' };
    const eff = effectiveStats();
    const totalCasts = Math.max(100, eff.endurance * 2);
    const now = Date.now();
    state.run = {
      startedAt: now,
      nextCastAt: now + CAST_INTERVAL_MS,
      remaining: totalCasts,
      totalCasts,
      casts: 0,
      gold: 0,
      exp: 0,
      fish: 0,
      bait: state.bait,
    };
    save();
    emit('run', state.run);
    return { ok: true, totalCasts };
  }

  function stopRun(reason) {    if (!state.run) return { ok: false, msg: '现在没有在钓鱼。' };
    const summary = Object.assign({}, state.run);
    state.run = null;
    save();
    emit('stop', summary);
    return { ok: true, summary, reason };
  }

  // 结算到期杆数（在线 tick 与离线补算共用）
  function settle(nowMs) {
    const s = state;
    if (!s.run) return { casts: 0, results: [], ended: false };
    const results = [];
    let guard = 0;
    while (s.run && nowMs >= s.run.nextCastAt && s.run.remaining > 0 && guard < 5000) {
      const castTime = s.run.nextCastAt;
      const r = rollCast(castTime);
      if (!r) break;
      // 落后超过一个周期才算离线补算，用于区分「在线/离线」任务与成就
      r.mode = nowMs - castTime > CAST_INTERVAL_MS + 3000 ? 'offline' : 'online';
      applyResult(r);
      s.run.remaining -= 1;
      s.run.casts += 1;
      s.run.gold += r.gold;
      s.run.exp += r.exp;
      s.run.fish += r.quantity;
      results.push(r);
      s.run.nextCastAt += CAST_INTERVAL_MS;
      guard += 1;
      if (s.run.remaining <= 0) break;
    }
    let ended = false;
    if (s.run && s.run.remaining <= 0) {
      const summary = Object.assign({}, s.run);
      s.run = null;
      ended = true;
      emit('stop', summary);
    }
    let quest = null;
    if (results.length) {
      quest = progressQuests(results);
      save();
    }
    return { casts: results.length, results, ended, quest };
  }

  // ---------- 操作 ----------
  function fmt(n) { return Math.round(n).toLocaleString('en-US'); }

  // 鱼篓里一条鱼的实际卖价（含泰坦鱼按力量放大的部分）
  function fishStackValue(id) {
    const s = state;
    const have = s.fish[id] || 0;
    if (!have) return 0;
    const stored = s.fishValue[id];
    if (stored == null) {
      const def = fishById.get(id);
      return (def ? def.p : 0) * have;
    }
    return stored;
  }

  function sellFish(fishId, qty) {
    const s = state;
    if (fishId === null || fishId === 'all') {
      let gold = 0; let count = 0;
      for (const [id, n] of Object.entries(s.fish)) {
        if (!n) continue;
        const def = fishById.get(id);
        if (!def) continue;
        gold += fishStackValue(id);
        count += n;
        s.fish[id] = 0;
        s.fishValue[id] = 0;
      }
      if (!count) return { ok: false, msg: '鱼篓是空的。' };
      s.gold += gold;
      s.tally.npcSold += count;
      save();
      return { ok: true, msg: `卖出 ${fmt(count)} 条鱼，获得 ${fmt(gold)} 金币。`, gold, count };
    }
    const def = fishById.get(fishId);
    if (!def) return { ok: false, msg: '没有这种鱼。' };
    const have = s.fish[fishId] || 0;
    if (!have) return { ok: false, msg: `${def.n} 已售罄。` };
    const n = Math.min(have, qty || have);
    const stack = fishStackValue(fishId);
    const gold = n >= have ? stack : Math.round((stack * n) / have);
    s.fish[fishId] = have - n;
    s.fishValue[fishId] = Math.max(0, stack - gold);
    s.gold += gold;
    s.tally.npcSold += n;
    save();
    return { ok: true, msg: `卖出 ${def.n} ×${fmt(n)}，获得 ${fmt(gold)} 金币。`, gold, count: n };
  }

  function buyRod(id) {
    const def = rodById.get(id);
    if (!def) return { ok: false, msg: '没有这根鱼竿。' };
    if (state.rods[id]) return { ok: false, msg: '已经拥有这根鱼竿了。' };
    if (state.level < def.lv) return { ok: false, msg: `需要等级 ${def.lv}。` };
    if (state.gold < def.cost) return { ok: false, msg: `金币不足，需要 ${fmt(def.cost)}。` };
    state.gold -= def.cost;
    state.rods[id] = { level: 1 };
    save();
    return { ok: true, msg: `购入 ${def.name}。` };
  }

  function equipRod(id) {
    if (!state.rods[id]) return { ok: false, msg: '还没有这根鱼竿。' };
    state.rod = id;
    save();
    return { ok: true, msg: `换上 ${rodById.get(id).name}。` };
  }

  function rodUpgradeCostFor(id, times) {
    const def = rodById.get(id);
    const cur = (state.rods[id] && state.rods[id].level) || 1;
    let total = 0;
    let lv = cur;
    for (let i = 0; i < times && lv < def.max; i += 1) {
      total += Math.floor(def.upCost * Math.pow(def.growth, lv - 1));
      lv += 1;
    }
    return { total, from: cur, to: lv };
  }

  function upgradeRod(times) {
    const id = state.rod;
    const def = rodById.get(id);
    const cur = state.rods[id] ? state.rods[id].level : 1;
    if (cur >= def.max) return { ok: false, msg: `${def.name} 已到顶级 Lv${def.max}。` };
    if (!def.upCost) return { ok: false, msg: `${def.name} 无法升级。` };
    const plan = rodUpgradeCostFor(id, times || 1);
    if (plan.total > state.gold) return { ok: false, msg: `金币不足，升级到 Lv${plan.to} 需要 ${fmt(plan.total)}。` };
    state.gold -= plan.total;
    state.rods[id].level = plan.to;
    state.tally.rodLevelsGained += Math.max(0, plan.to - cur);
    save();
    return { ok: true, msg: `${def.name} 升至 Lv${plan.to}，花费 ${fmt(plan.total)} 金币。`, level: plan.to };
  }

  function buyBait(id, qty) {
    const def = baitById.get(id);
    if (!def) return { ok: false, msg: '没有这种鱼饵。' };
    if (def.unlimited) return { ok: false, msg: '基础饵无限供应。' };
    const n = Math.max(1, qty || 100);
    const cost = def.price * n;
    if (state.gold < cost) return { ok: false, msg: `金币不足，${n} 个${def.name}需要 ${fmt(cost)}。` };
    state.gold -= cost;
    const bag = state.baits[id] || { qty: 0, auto: false, autoQty: 100 };
    bag.qty += n;
    state.baits[id] = bag;
    save();
    return { ok: true, msg: `购入 ${def.name} ×${fmt(n)}，花费 ${fmt(cost)} 金币。` };
  }

  function selectBait(id) {
    const def = baitById.get(id);
    if (!def) return { ok: false, msg: '没有这种鱼饵。' };
    if (!def.unlimited && !(state.baits[id] && state.baits[id].qty > 0)) return { ok: false, msg: `${def.name} 数量为 0，先买一些。` };
    state.bait = id;
    save();
    return { ok: true, msg: `换上 ${def.name}。` };
  }

  function setAutoRefill(onOff, qty) {
    const id = state.bait;
    const def = baitById.get(id);
    if (!def || def.unlimited) return { ok: false, msg: '基础饵无需补货。' };
    const bag = state.baits[id] || { qty: 0, auto: false, autoQty: 100 };
    bag.auto = onOff;
    if (qty) bag.autoQty = Math.max(1, qty);
    state.baits[id] = bag;
    save();
    return { ok: true, msg: `${def.name} 自动补货 ${onOff ? '开启' : '关闭'}（每次补 ${bag.autoQty}）。` };
  }

  // 全局自动补饵：一次设置，所有付费鱼饵通用
  function setBaitAuto(onOff, qty) {
    const cur = state.baitAuto || { on: false, qty: 100 };
    cur.on = Boolean(onOff);
    if (qty) cur.qty = Math.max(1, Math.floor(qty));
    state.baitAuto = cur;
    save();
    const def = baitById.get(state.bait);
    const name = def ? def.name : '当前鱼饵';
    if (cur.on) {
      return { ok: true, msg: `全局自动补饵已开启：任何付费鱼饵用完自动买 ${fmt(cur.qty)} 个（${name} 生效中）。` };
    }
    return { ok: true, msg: '全局自动补饵已关闭：鱼饵用完后会切回基础饵。' };
  }

  // 水边行囊：列出钓鱼途中可以顺手改的东西（换图 / 换饵 / 换竿 / 换装备）
  function watersidePublic() {
    const s = state;
    return {
      running: Boolean(s.run),
      biome: s.biome,
      bait: s.bait,
      rod: s.rod,
      biomes: D.biomes.filter((b) => s.unlocked[b.id]).map((b) => ({ id: b.id, name: b.name, cur: s.biome === b.id })),
      baits: D.baits.map((b) => ({
        id: b.id,
        name: b.name,
        unlimited: Boolean(b.unlimited),
        qty: b.unlimited ? Infinity : ((s.baits[b.id] && s.baits[b.id].qty) || 0),
        price: b.price || 0,
        cur: s.bait === b.id,
      })),
      rods: D.rods.filter((r) => s.rods[r.id]).map((r) => ({
        id: r.id, name: r.name, level: s.rods[r.id].level, cur: s.rod === r.id,
      })),
      gear: s.gear.map((g) => ({ id: g.id, name: g.name, slot: g.slot, rarity: g.rarity, level: g.level })),
    };
  }

  function unlockBiome(id) {
    const b = biomeById.get(id);
    if (!b) return { ok: false, msg: '没有这张地图。' };
    if (state.unlocked[id]) return { ok: false, msg: '这张地图已经解锁。' };
    if (state.level < b.lv) return { ok: false, msg: `需要等级 ${b.lv} 才能解锁 ${b.name}。` };
    if (state.gold < b.cost) return { ok: false, msg: `金币不足，解锁 ${b.name} 需要 ${fmt(b.cost)}。` };
    state.gold -= b.cost;
    state.unlocked[id] = true;
    save();
    return { ok: true, msg: `解锁 ${b.name}。` };
  }

  function gotoBiome(id) {
    const b = biomeById.get(id);
    if (!b) return { ok: false, msg: '没有这张地图。' };
    if (!state.unlocked[id]) return { ok: false, msg: `${b.name} 尚未解锁。` };
    // 钓鱼途中也能换图：下一杆起生效，已排队的杆数沿用当前图的收益
    state.biome = id;
    save();
    return { ok: true, msg: `前往 ${b.name}。` };
  }

  function equipGear(gid) {
    const g = state.gear.find((x) => x.id === gid);
    if (!g) return { ok: false, msg: '没有这件装备。' };
    const slots = g.slot === 'ring' ? ['ring1', 'ring2'] : [g.slot];
    const empty = slots.find((sl) => !state.equipped[sl]);
    const target = empty || slots[0];
    state.equipped[target] = g.id;
    save();
    return { ok: true, msg: `装备 ${g.name}（${SLOT_NAME[g.slot]}位）。`, slot: target };
  }

  function unequip(slot) {
    if (!state.equipped[slot]) return { ok: false, msg: '这个部位没有装备。' };
    delete state.equipped[slot];
    save();
    return { ok: true, msg: '已卸下。' };
  }

  function upgradeGear(gid) {
    const g = state.gear.find((x) => x.id === gid);
    if (!g) return { ok: false, msg: '没有这件装备。' };
    if (g.level >= 10) return { ok: false, msg: `${g.name} 已达 +10。` };
    const cost = gearUpgradeCost(g.rarity, g.level);
    if (state.gold < cost) return { ok: false, msg: `金币不足，强化需要 ${fmt(cost)}。` };
    state.gold -= cost;
    g.level += 1;
    state.tally.gearUpgrades += 1;
    save();
    return { ok: true, msg: `${g.name} 强化至 +${g.level}，花费 ${fmt(cost)} 金币。` };
  }

  function sellGear(gid) {
    const idx = state.gear.findIndex((x) => x.id === gid);
    if (idx < 0) return { ok: false, msg: '没有这件装备。' };
    const g = state.gear[idx];
    for (const [slot, id] of Object.entries(state.equipped)) if (id === g.id) delete state.equipped[slot];
    state.gear.splice(idx, 1);
    const value = GEAR_SELL[g.rarity] || 0;
    state.gold += value;
    save();
    return { ok: true, msg: `分解 ${g.name}，获得 ${fmt(value)} 金币。`, gold: value };
  }

  function allocate(stat, points) {
    if (!STAT_NAME[stat]) return { ok: false, msg: '属性只有 力量 / 智力 / 运气 / 耐力。' };
    let n = Math.max(1, points || 1);
    if (n > state.unspent) n = state.unspent;
    if (n <= 0) {
      return { ok: false, msg: `没有剩余属性点。可用金币购买：每点 ${fmt(STAT_COST_PER_POINT)} 金币（「买点 力量 1」）。` };
    }
    state.unspent -= n;
    state.base[stat] += n;
    save();
    return { ok: true, msg: `${STAT_NAME[stat]} +${n}，当前 ${state.base[stat]}。` };
  }

  function buyStatPoint(stat, points) {
    if (!STAT_NAME[stat]) return { ok: false, msg: '属性只有 力量 / 智力 / 运气 / 耐力。' };
    const n = Math.max(1, points || 1);
    const cost = n * STAT_COST_PER_POINT;
    if (state.gold < cost) return { ok: false, msg: `金币不足，${n} 点需要 ${fmt(cost)}。` };
    state.gold -= cost;
    state.base[stat] += n;
    save();
    return { ok: true, msg: `花 ${fmt(cost)} 金币买下 ${n} 点${STAT_NAME[stat]}，当前 ${state.base[stat]}。` };
  }

  function resetStats() {
    if (state.gold < STAT_RESET_COST) return { ok: false, msg: `金币不足，洗点需要 ${fmt(STAT_RESET_COST)}。` };
    const total = state.base.strength + state.base.intelligence + state.base.luck + state.base.endurance;
    state.gold -= STAT_RESET_COST;
    state.base = { strength: 0, intelligence: 0, luck: 0, endurance: 100 };
    state.unspent += Math.max(0, total - 100);
    save();
    return { ok: true, msg: `洗点完成，返还 ${state.unspent} 点属性点。` };
  }

  function today() {
    const d = new Date(Date.now() + 8 * 3600 * 1000);
    return d.toISOString().slice(0, 10);
  }

  function checkin() {
    const t = today();
    if (state.checkin.last === t) return { ok: false, msg: '今天已经签到过了。' };
    let cycle = 1;
    if (state.checkin.last) {
      const last = new Date(state.checkin.last + 'T00:00:00+08:00').getTime();
      const now = new Date(t + 'T00:00:00+08:00').getTime();
      const diff = Math.round((now - last) / 86400000);
      cycle = diff === 1 ? (state.checkin.cycle % 7) + 1 : 1;
    }
    const reward = CHECKIN_REWARDS[cycle - 1];
    state.gold += reward.gold;
    state.relics += reward.relics;
    state.fragments += reward.fragments;
    state.checkin.last = t;
    state.checkin.cycle = cycle;
    save();
    return { ok: true, cycle, reward, msg: `第 ${cycle} 天签到：金币 +${fmt(reward.gold)}，遗物 +${fmt(reward.relics)}，碎片 +${fmt(reward.fragments)}${reward.chest ? `，${reward.chest} ×1` : ''}。` };
  }

  function exportSave() {
    return btoa(unescape(encodeURIComponent(JSON.stringify(state))));
  }

  function importSave(text) {
    try {
      const parsed = JSON.parse(decodeURIComponent(escape(atob(text.trim()))));
      if (!parsed || typeof parsed !== 'object' || !parsed.base) throw new Error('bad');
      state = Object.assign(newState(), parsed);
      state.name = normalizeName(parsed.name);
      state.tally = Object.assign(newTally(), parsed.tally || {});
      state.tally.weatherCasts = (parsed.tally && parsed.tally.weatherCasts) || {};
      state.tally.baitCasts = (parsed.tally && parsed.tally.baitCasts) || {};
      state.tally.biomeCasts = (parsed.tally && parsed.tally.biomeCasts) || {};
      state.quests = parsed.quests || {};
      state.ach = parsed.ach || {};
      state.talents = parsed.talents || {};
      state.fishValue = parsed.fishValue || {};
      state.shop = normalizeShop(parsed.shop);
      state.baitAuto = normalizeBaitAuto(parsed.baitAuto);
      state.autoSell = Object.assign({ on: false, maxRarity: 'fine' }, parsed.autoSell || {});
      save();
      return { ok: true, msg: '存档已导入。' };
    } catch (e) {
      return { ok: false, msg: '存档串无法解析。' };
    }
  }

  function reset() {
    state = newState();
    noteLogin();
    save();
    return { ok: true, msg: '已重置，从月落溪谷重新开始。' };
  }

  window.ARC = {
    D, RARITY_ORDER, RARITY_NAME, STAT_NAME, SLOT_NAME, GEAR_TEMPLATES,
    LEVEL_EXP, levelMultiplier, CAST_INTERVAL_MS, WEATHER_CYCLE_MS,
    MASTERY_RARITIES, CHECKIN_REWARDS,
    fishById, fishPool, fishByBiome, biomeById, rodById, baitById, weatherById,
    get state() { return state; },
    stats, effectiveStats, masteryNode, masteryRequired, masteryTargetFish, masteryBonus,
    weatherFor, currentWeather, fishRarityProbabilities, categoryProbabilities,
    maximumFishQuantity, computeRareFishHardPity, gearStatsAtLevel, gearUpgradeCost, qualityStarsFor,
    gearSellValue: (rarity) => GEAR_SELL[rarity] || 0,
    load, save, on, settle, startRun, stopRun, rename, normalizeName,
    sellFish, buyRod, equipRod, upgradeRod, rodUpgradeCostFor, buyBait, selectBait, setAutoRefill, setBaitAuto,
    unlockBiome, gotoBiome, equipGear, unequip, upgradeGear, sellGear, watersidePublic,
    allocate, buyStatPoint, resetStats, checkin, exportSave, importSave, reset, today,
    fmt,
    // 任务
    QUEST_PERIODS, QUEST_REROLL_COST, QUEST_REWARD_RELICS, periodInfoFor, activePeriodKeys,
    ensureQuests, questsPublic, rerollQuests,
    // 成就 / 称号
    ACH_LIST, ACH_BY_ID, TITLE_BY_ID, achievementsPublic, claimAchievement, claimAllAchievements,
    ownedTitles, equipTitle, syncAchievements, achValue,
    // 专精天赋
    TALENTS, TALENT_MAP, talentState, upgradeTalent, resetTalents, talentCostFor, masteryTotalLevels,
    // 泰坦鱼
    TITAN_SCALE, titanUnitsFor, titanUnitSellPrice, fishStackValue,
    // 遗物商店
    SHOP_BUFFS, WEEKLY_EXCHANGE_CONFIG, FRAGMENT_WEEKLY_LIMIT, RELICS_PER_FRAGMENT,
    weekStartInfo, weeklyUnitPrice, weeklyExchangeCost, activeBuffs, shopPublic,
    buyShopBuff, weeklyExchange, fragmentToRelic,
    // 杂项
    chinaDate, unlockedSet, discoveredTotal, discoveredByBiome, rodTotalLevels,
  };
})();
