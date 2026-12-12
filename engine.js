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
  // 宝箱分档（V3.3.2）：把原来 20~50 倍的连续随机拆成三档固定倍率
  const CHEST_TIERS = [
    { id: 'wood', name: '木箱', mult: 20 },
    { id: 'silver', name: '银箱', mult: 35 },
    { id: 'gold', name: '金箱', mult: 50 },
  ];
  // 原版装备宝箱（seed/run.ts CHESTS）：背包实物，开箱按千分比权重出装备
  // payment: 每种货币的单价与每日限购；arcane 连续 1500 次没出奥秘强制保底
  const CHEST_DEFS = [
    { id: 'rusted', name: '锈蚀宝箱', payments: { gold: { price: 25000, limit: null } },
      weights: { common: 600, uncommon: 250, fine: 100, rare: 40, epic: 10 } },
    { id: 'magic', name: '魔法宝箱', payments: { gold: { price: 250000, limit: null } },
      weights: { uncommon: 200, fine: 400, rare: 200, epic: 150, legendary: 40, mythic: 10 } },
    { id: 'mysterious', name: '神话宝箱', payments: { gold: { price: 500000, limit: null } },
      weights: { fine: 400, rare: 300, epic: 200, legendary: 75, mythic: 20, exotic: 5 } },
    { id: 'arcane', name: '奥术宝箱', payments: {
      gold: { price: 1000000, limit: 50 }, relic: { price: 800, limit: 25 }, fragment: { price: 80, limit: 25 },
    }, weights: { fine: 50, rare: 350, epic: 400, legendary: 160, mythic: 30, exotic: 9, arcane: 1 } },
  ];
  const CHEST_BY_ID = new Map(CHEST_DEFS.map((c) => [c.id, c]));
  const ARCANE_CHEST_HARD_PITY = 1500;
  const CHEST_CURRENCY_NAME = { gold: '金币', relic: '遗物', fragment: '碎片' };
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
  const MASTERY_BASE = { common: 2500, uncommon: 1500, fine: 750, rare: 300, epic: 75, legendary: 25, mythic: 10, exotic: 2, arcane: 1 };

  // 每日专精任务（V3.2.7）：每天指定一条目标鱼，钓够数量给 1 点专精点。
  // 每张图各稀有度的鱼种数是固定的（12 普通 / 10 罕见 / 8 精良 / 8 稀有 / 8 史诗 / 各 5 高阶），
  // 按「一轮约 200 杆」反推出可达成的数量；神话以上一天一两条根本不现实，所以只抽前四档。
  const DAILY_RARITIES = ['common', 'uncommon', 'fine', 'rare'];
  const DAILY_NEED = { common: 10, uncommon: 6, fine: 4, rare: 2 };
  const DAILY_REWARD_POINTS = 1;

  // 收藏奖励（V3.2.7）：集齐某张图鉴的全部鱼种 → 一次性遗物 + 该图永久金币 / 经验加成 + 专属称号
  const COLLECTION_BONUS_BP = 300;      // 每张图集齐：金币 +3%、经验 +3%
  const COLLECTION_RELICS_STEP = 50;    // 第 1 张图 50 遗物，第 2 张 100，依次递增

  // 传奇鱼获记录：神话及以上留档，可回看时间与水域
  const LEGEND_MIN_RARITY = 6;
  const LEGEND_MAX = 200;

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
      fish: {},
      codex: {},
      gear: [],
      gearSeq: 1,
      equipped: {},
      mastery: {},
      pity: { exCur: 0, exMax: 0, arCur: 0, arMax: 0 },
      casts: 0, totalFish: 0, totalGear: 0, totalChests: 0, totalRelicDrops: 0,
      checkin: { last: null, cycle: 1 },
      run: null,
      history: { best: null },
      // 任务 / 成就 / 天赋 / 泰坦鱼
      quests: {},
      ach: {},
      title: null,
      talents: {},
      fishValue: {},
      // 遗物商店：生效中的增益 + 本周兑换记录（按周 key 存，跨周自动失效）
      shop: { buffs: [], exchange: {} },
      // 原版装备宝箱：背包里的实物 + 奥术宝箱保底计数 + 今日各货币已买数
      chestBag: { rusted: 0, magic: 0, mysterious: 0, arcane: 0 },
      chestPity: 0,
      chestBought: {},
      // V3.2.7：每日专精任务 / 任务额外给的专精点 / 收藏奖励 / 自动出售 / 鱼获对比 / 传奇鱼获
      dailyQuest: null,
      talentExtra: 0,
      collections: {},
      autoSell: 0,
      fishBest: {},
      legend: [],
      tally: newTally(),
    };
  }

  function newTally() {
    return {
      onlineCasts: 0, offlineCasts: 0, chestsOpened: 0, gearUpgrades: 0, npcSold: 0,
      relicsTotal: 0, rodLevelsGained: 0, loginDays: 0, lastDay: null,
      weatherCasts: {}, baitCasts: {}, biomeCasts: {},
      firstLegendary: 0, firstMythic: 0, firstExotic: 0, firstArcane: 0,
      // 统计页用：累计产出与各水域产出（V3.2.6 新增，旧档自动补齐）
      totalGold: 0, totalExp: 0, activeMs: 0,
      biomeGold: {}, biomeExp: {}, biomeFish: {},
      rarityFish: {},
      // V3.2.7：自动出售掉的鱼（数量与折算金币），统计页单独显示
      autoSoldCount: 0, autoSoldGold: 0,
      dailyQuestDone: 0,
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

  // 旧档兼容：宝箱背包 / 保底 / 今日限购。只增不改，跨天自动清空当日计数
  function normalizeChestBag(rawBag, rawPity, rawBought) {
    const bag = { rusted: 0, magic: 0, mysterious: 0, arcane: 0 };
    if (rawBag && typeof rawBag === 'object') {
      for (const k of Object.keys(bag)) bag[k] = Math.max(0, Math.floor(Number(rawBag[k]) || 0));
    }
    const d = today();
    const bought = rawBought && rawBought.date === d && rawBought.counts && typeof rawBought.counts === 'object'
      ? rawBought.counts : {};
    return { bag, pity: Math.max(0, Math.floor(Number(rawPity) || 0)), bought };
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

  // 旧档兼容：自动出售阈值（0 = 关闭；N = 稀有度索引小于 N 的鱼获直接折算金币）
  function normalizeAutoSell(raw) {
    const n = Math.floor(Number(raw));
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.min(RARITY_ORDER.length, n);
  }

  // 旧档兼容：每日专精任务记录，字段不全就当没有（第二天会重新抽）
  function normalizeDailyQuest(raw) {
    if (!raw || typeof raw !== 'object' || !raw.fishId || !raw.key) return null;
    const need = Math.max(1, Math.floor(Number(raw.need) || 1));
    return {
      key: String(raw.key),
      fishId: String(raw.fishId),
      name: String(raw.name || ''),
      rarity: RARITY_ORDER.indexOf(raw.rarity) >= 0 ? raw.rarity : 'common',
      biomeId: String(raw.biomeId || ''),
      need,
      prog: Math.max(0, Math.min(need, Math.floor(Number(raw.prog) || 0))),
      done: Boolean(raw.done),
      doneAt: Number(raw.doneAt) || 0,
    };
  }

  // 旧档兼容：传奇鱼获只保留字段完整的条目
  function normalizeLegend(raw) {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((x) => x && typeof x === 'object' && x.id && RARITY_ORDER.indexOf(x.rarity) >= LEGEND_MIN_RARITY)
      .slice(0, LEGEND_MAX)
      .map((x) => ({
        id: String(x.id),
        name: String(x.name || ''),
        rarity: x.rarity,
        biomeId: String(x.biomeId || ''),
        at: Number(x.at) || 0,
        qty: Math.max(1, Math.floor(Number(x.qty) || 1)),
        unit: Math.max(0, Math.floor(Number(x.unit) || 0)),
      }));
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

  // ================= 装备宝箱（原版 inventory.ts openChest / seed CHESTS）=================
  function chestPublic() {
    if (!state.chestBought || state.chestBought.date !== today()) {
      state.chestBought = { date: today(), counts: {} };
    }
    const counts = state.chestBought.counts;
    return CHEST_DEFS.map((def) => ({
      id: def.id, name: def.name,
      owned: state.chestBag[def.id] || 0,
      weights: Object.assign({}, def.weights),
      payments: Object.keys(def.payments).map((cur) => ({
        currency: cur, name: CHEST_CURRENCY_NAME[cur], price: def.payments[cur].price,
        limit: def.payments[cur].limit,
        bought: counts[def.id + ':' + cur] || 0,
        remaining: def.payments[cur].limit == null ? null : Math.max(0, def.payments[cur].limit - (counts[def.id + ':' + cur] || 0)),
      })),
      pity: def.id === 'arcane' ? { cur: state.chestPity || 0, max: ARCANE_CHEST_HARD_PITY } : null,
    }));
  }

  function buyChest(id, currency, qty) {
    const def = CHEST_BY_ID.get(id);
    if (!def) return { ok: false, msg: '没有这种宝箱。' };
    const pay = def.payments[currency];
    if (!pay) return { ok: false, msg: `${def.name} 不支持这种货币。` };
    qty = Math.floor(Number(qty));
    if (!Number.isFinite(qty) || qty <= 0) return { ok: false, msg: '数量无效。' };
    if (pay.limit != null) {
      const bought = (state.chestBought.counts[id + ':' + currency] || 0);
      if (bought + qty > pay.limit) return { ok: false, msg: `今日限购 ${pay.limit} 个，还可买 ${Math.max(0, pay.limit - bought)} 个。` };
    }
    const cost = pay.price * qty;
    const field = currency === 'gold' ? 'gold' : currency === 'relic' ? 'relics' : 'fragments';
    if (state[field] < cost) return { ok: false, msg: `${CHEST_CURRENCY_NAME[currency]}不足，需要 ${fmt(cost)}。` };
    state[field] -= cost;
    state.chestBag[id] = (state.chestBag[id] || 0) + qty;
    if (pay.limit != null) {
      const key = id + ':' + currency;
      state.chestBought.counts[key] = (state.chestBought.counts[key] || 0) + qty;
    }
    save();
    return { ok: true, msg: `购入 ${def.name} ×${qty}，花费 ${fmt(cost)} ${CHEST_CURRENCY_NAME[currency]}。` };
  }

  // 按千分比权重抽稀有度，再用现有装备生成逻辑造一件装备
  function rollChestGear(def, forcedRarity) {
    const weights = def.weights;
    let rarity = null;
    if (forcedRarity && weights[forcedRarity]) {
      rarity = forcedRarity;
    } else {
      const total = Object.values(weights).reduce((a, b) => a + b, 0);
      let roll = rand() * total;
      for (const [r, w] of Object.entries(weights)) {
        roll -= w;
        if (roll < 0) { rarity = r; break; }
      }
      if (!rarity) rarity = Object.keys(weights)[0];
    }
    const tpl = pick(GEAR_TEMPLATES);
    const quality = Math.floor(rand() * 101);
    return {
      id: 'g' + (state.gearSeq++),
      templateId: tpl.id,
      name: tpl.name,
      slot: tpl.slot,
      rarity,
      quality,
      stars: qualityStarsFor(quality),
      stats: rollGearStats(tpl.id, quality, rarity),
      level: 0,
      biomeId: null,
      at: Date.now(),
      chest: true,
    };
  }

  function openChest(id, qty) {
    const def = CHEST_BY_ID.get(id);
    if (!def) return { ok: false, msg: '没有这种宝箱。' };
    qty = Math.floor(Number(qty));
    if (!Number.isFinite(qty) || qty <= 0) qty = 1;
    const owned = state.chestBag[id] || 0;
    if (qty > owned) return { ok: false, msg: `${def.name} 只有 ${owned} 个。` };
    const gears = [];
    let forced = 0;
    for (let i = 0; i < qty; i += 1) {
      let forceArcane = null;
      if (id === 'arcane' && (state.chestPity || 0) + 1 >= ARCANE_CHEST_HARD_PITY) {
        forceArcane = 'arcane';
        state.chestPity = 0;
      }
      const g = rollChestGear(def, forceArcane);
      if (forceArcane) forced += 1;
      if (id === 'arcane') {
        if (g.rarity === 'arcane') state.chestPity = 0;
        else state.chestPity = (state.chestPity || 0) + 1;
      }
      state.gear.push(g);
      gears.push(g);
    }
    state.chestBag[id] = owned - qty;
    state.totalChests = (state.totalChests || 0) + qty;
    state.tally.chestsOpened = (state.tally.chestsOpened || 0) + qty;
    state.totalGear = (state.totalGear || 0) + qty;
    save();
    const best = gears.reduce((a, g) => RARITY_ORDER.indexOf(g.rarity) > RARITY_ORDER.indexOf(a.rarity) ? g : a, gears[0]);
    const msg = `开启 ${def.name} ×${qty}，得到 ${qty} 件装备，最高 ${RARITY_NAME[best.rarity]}「${best.name}」${forced ? '（含奥秘保底）' : ''}。`;
    return { ok: true, gears, best, forced, msg };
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
        state.fishValue = parsed.fishValue && typeof parsed.fishValue === 'object' ? parsed.fishValue : {};
        state.shop = normalizeShop(parsed.shop);
        state.baitAuto = normalizeBaitAuto(parsed.baitAuto);
        const chest = normalizeChestBag(parsed.chestBag, parsed.chestPity, parsed.chestBought);
        state.chestBag = chest.bag; state.chestPity = chest.pity; state.chestBought = { date: today(), counts: chest.bought };
        state.tally = Object.assign(newTally(), parsed.tally || {});
        state.tally.weatherCasts = (parsed.tally && parsed.tally.weatherCasts) || {};
        state.tally.baitCasts = (parsed.tally && parsed.tally.baitCasts) || {};
        state.tally.biomeCasts = (parsed.tally && parsed.tally.biomeCasts) || {};
        state.tally.biomeGold = (parsed.tally && parsed.tally.biomeGold) || {};
        state.tally.biomeExp = (parsed.tally && parsed.tally.biomeExp) || {};
        state.tally.biomeFish = (parsed.tally && parsed.tally.biomeFish) || {};
        state.tally.rarityFish = (parsed.tally && parsed.tally.rarityFish) || {};
        state.tally.totalGold = (parsed.tally && parsed.tally.totalGold) || 0;
        state.tally.totalExp = (parsed.tally && parsed.tally.totalExp) || 0;
        state.tally.activeMs = (parsed.tally && parsed.tally.activeMs) || 0;
        state.tally.autoSoldCount = (parsed.tally && parsed.tally.autoSoldCount) || 0;
        state.tally.autoSoldGold = (parsed.tally && parsed.tally.autoSoldGold) || 0;
        state.tally.dailyQuestDone = (parsed.tally && parsed.tally.dailyQuestDone) || 0;
        // V3.2.7 字段：只增不改，旧档缺什么补什么
        state.dailyQuest = normalizeDailyQuest(parsed.dailyQuest);
        state.talentExtra = Math.max(0, Math.floor(Number(parsed.talentExtra) || 0));
        state.collections = parsed.collections && typeof parsed.collections === 'object' ? parsed.collections : {};
        state.autoSell = normalizeAutoSell(parsed.autoSell);
        state.fishBest = parsed.fishBest && typeof parsed.fishBest === 'object' ? parsed.fishBest : {};
        state.legend = normalizeLegend(parsed.legend);
        noteLogin();
        // 老档可能在本版本之前就集齐过某张图：补发一次收藏奖励
        const backfill = checkCollections();
        if (backfill.length) save();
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

  // ---------- 统计总览（统计页用，全部来自存档，不做额外采集） ----------
  function statsOverview() {
    const s = state;
    const t = s.tally;
    // 累计有效游玩时长：抛竿数 × 6 秒（离线补算也计入），旧档没有 activeMs 时用它兜底
    const activeMs = Math.max(t.activeMs || 0, (s.casts || 0) * CAST_INTERVAL_MS);
    const hours = activeMs / 3600000;
    // 旧档没有 totalGold / totalExp：用「当前配置的理论单杆收益 × 累计抛竿」估算，
    // 并在 estimated 标记里告诉 UI 这不是实测值
    const theory = theoryPerCast();
    const estimated = !t.totalGold && !t.totalExp && (s.casts || 0) > 0;
    const goldTotal = t.totalGold || Math.round(theory.gold * (s.casts || 0));
    const expTotal = t.totalExp || Math.round(theory.exp * (s.casts || 0));
    const perHour = (v) => (hours > 0.0001 ? v / hours : 0);

    const rarity = RARITY_ORDER.map((r) => ({ rarity: r, qty: t.rarityFish[r] || 0 }));
    const raritySum = rarity.reduce((a, x) => a + x.qty, 0);

    const biomes = D.biomes.map((b) => {
      const casts = t.biomeCasts[b.id] || 0;
      const gold = t.biomeGold[b.id] || 0;
      const exp = t.biomeExp[b.id] || 0;
      const fish = t.biomeFish[b.id] || 0;
      return {
        id: b.id, name: b.name, unlocked: Boolean(s.unlocked[b.id]),
        casts, gold, exp, fish,
        goldPerCast: casts > 0 ? gold / casts : 0,
        expPerCast: casts > 0 ? exp / casts : 0,
      };
    }).filter((x) => x.casts > 0 || x.unlocked)
      .sort((a, b) => b.gold - a.gold || b.casts - a.casts);

    return {
      casts: s.casts, hours, activeMs,
      goldTotal, expTotal, estimated,
      goldPerHour: perHour(goldTotal), expPerHour: perHour(expTotal),
      goldPerCast: s.casts > 0 ? goldTotal / s.casts : theory.gold,
      expPerCast: s.casts > 0 ? expTotal / s.casts : theory.exp,
      onlineCasts: t.onlineCasts || 0, offlineCasts: t.offlineCasts || 0,
      rarity, raritySum, biomes,
      totalFish: s.totalFish || 0,
      totalGear: s.totalGear || 0,
      totalChests: s.totalChests || 0,
      totalRelics: t.relicsTotal || 0,
      loginDays: t.loginDays || 0,
      // V3.2.7：自动出售掉的鱼（不进鱼篓，但计入累计产出）
      autoSoldCount: t.autoSoldCount || 0,
      autoSoldGold: t.autoSoldGold || 0,
      autoSell: s.autoSell || 0,
      dailyQuestDone: t.dailyQuestDone || 0,
      legendCount: (s.legend || []).length,
      collectionsDone: Object.keys(s.collections || {}).length,
    };
  }

  // 当前配置下的理论单杆收益（旧档没有历史累计时用来兜底，避免统计页全是 0）
  function theoryPerCast() {
    const s = state;
    const biome = biomeById.get(s.biome);
    if (!biome) return { gold: 0, exp: 0 };
    const eff = effectiveStats();
    const { weather } = weatherFor(s.biome, Date.now());
    const tb = talentBonuses();
    const mBonus = masteryBonus(s.biome);
    const isGilded = Boolean(weather.goldBonus);
    const enduranceGoldBonus = Math.floor(Math.max(0, eff.endurance) / 150) * 5;
    const intelligenceGoldBonus = Math.floor(Math.max(0, eff.intelligence) / 150) * 5;
    const wGoldMin = weather.goldBonus ? weather.goldBonus[0] : 0;
    const wGoldMax = weather.goldBonus ? weather.goldBonus[1] : 0;
    const gMin = Math.floor(biome.goldMin * biome.mult) + enduranceGoldBonus + wGoldMin +
      tb.goldMin + (isGilded ? tb.gildedMin : 0);
    const gMax = Math.floor(biome.goldMax * biome.mult) + intelligenceGoldBonus + wGoldMax +
      tb.goldMax + (isGilded ? tb.gildedMax : 0);
    const goldAvg = (gMin + gMax) / 2;
    const gold = goldAvg * (1 + mBonus.goldBp / 10000);
    // 经验：按各稀有度等概率粗估倍率，只用于展示量级
    const intelMult = 1 + Math.min(10, Math.max(0, eff.intelligence) / 100);
    const xpMult = 1 + mBonus.xpBp / 10000 + tb.xpBp / 10000 + activeBuffs().expBp / 10000;
    const exp = 6.75 * levelMultiplier(s.level) * 1.05 * xpMult * weather.xp * intelMult;
    return { gold, exp };
  }

  // ---------- 图鉴追猎（V3.2.8） ----------
  // 纯计算：按当前水域 / 天气 / 幸运 / 鱼饵权重，算「某一杆钓到这条鱼」的概率。
  // 不写存档，图鉴卡片与追猎横幅共用。
  function huntPlan(fishId, nowMs) {
    const f = fishById.get(fishId);
    if (!f) return { ok: false, msg: '没有这种鱼。' };
    const s = state;
    const at = nowMs || Date.now();
    const { weather } = weatherFor(f.b, at);
    const eff = effectiveStats();
    const rodDef = rodById.get(s.rod);
    const gearRodMult = rodDef && rodDef.gearMult ? rodDef.gearMult : 1;
    const chestRodMult = rodDef && rodDef.chestMult ? rodDef.chestMult : 1;
    const pool = fishPool.get(f.b + ':' + f.r) || [];
    if (!pool.length) return { ok: false, msg: '这条鱼不在任何水域里。' };
    const rarityIndex = RARITY_ORDER.indexOf(f.r);

    // 鱼饵会开启遗物 / 装备 / 宝箱类别，所以用每套饵自己的开关算鱼获类别概率
    function fishCategoryOf(bait) {
      const cats = categoryProbabilities({
        allowsRelic: Boolean(bait && bait.relic),
        allowsGear: Boolean(bait && bait.gear),
        allowsChest: Boolean(bait && bait.chest),
        gearRodMultiplier: gearRodMult,
        chestRodMultiplier: chestRodMult,
        weatherGearMultiplier: weather.gearCat,
        weatherRelicMultiplier: weather.relicCat,
      });
      return (cats.find((x) => x.category === 'fish') || {}).probability || 0;
    }

    function chanceWith(bait) {
      if (!bait || rarityIndex < bait.min || rarityIndex > bait.max) return 0;
      const probs = fishRarityProbabilities({
        minRarityIndex: bait.min,
        maxRarityIndex: bait.max,
        selectedLuck: eff.luck,
        baitLuck: bait.luck,
        baitMultipliers: bait.mult,
        weatherMultipliers: weather.rarity,
      });
      const rp = probs.find((p) => p.rarity === f.r);
      return fishCategoryOf(bait) * (rp ? rp.probability : 0) / pool.length;
    }

    // 和抛竿结算用同一套补货规则：全局补饵优先，否则看该饵自己的自动补货开关
    const usable = D.baits.filter((b) => {
      if (b.unlimited || (s.baits[b.id] && s.baits[b.id].qty > 0)) return true;
      const refill = baitRefillOf(b.id);
      return refill.on && s.gold >= b.price * refill.qty;
    });
    const ranked = usable.map((b) => ({ bait: b, chance: chanceWith(b) }))
      .sort((a, b) => b.chance - a.chance || a.bait.price - b.bait.price || (a.bait.id < b.bait.id ? -1 : 1));
    const best = ranked[0] || { bait: baitById.get('bait_basic'), chance: 0 };
    const curBait = baitById.get(s.bait) || baitById.get('bait_basic');
    // 挑中的饵若是零库存靠自动补货撑着，标记出来给横幅提示「下一杆先补货」
    const bestStock = (s.baits[best.bait.id] && s.baits[best.bait.id].qty) || 0;
    const bestRefill = baitRefillOf(best.bait.id);
    const bestNeedRefill = !best.bait.unlimited && bestStock <= 0 && bestRefill.on && s.gold >= best.bait.price * bestRefill.qty;
    return {
      ok: true,
      fish: { id: f.id, name: f.n, rarity: f.r, biomeId: f.b, biomeName: (biomeById.get(f.b) || {}).name || f.b },
      best: {
        baitId: best.bait.id, baitName: best.bait.name, baitPrice: best.bait.price,
        chance: best.chance, owned: usable.some((b) => b.id === best.bait.id),
        stock: bestStock, needRefill: bestNeedRefill, refillQty: bestRefill.qty,
      },
      current: { baitId: curBait.id, baitName: curBait.name, chance: chanceWith(curBait) },
      categoryFish: fishCategoryOf(best.bait),
      poolSize: pool.length,
      rarityIndex,
      // 哪些鱼饵的稀有度区间覆盖这条鱼；用于「当前鱼饵钓不到」的具体建议
      reachableBaits: D.baits.filter((b) => rarityIndex >= b.min && rarityIndex <= b.max).map((b) => b.id),
      needBaits: D.baits
        .filter((b) => !b.unlimited && rarityIndex >= b.min && rarityIndex <= b.max &&
          (rarityIndex >= 5 ? b.luck >= 500 : b.price >= 100))
        .map((b) => b.name),
      weatherId: weather.id,
      weatherName: weather.name,
      at,
    };
  }

  // 一键追猎：切到目标水域 + 换上当前能用的、权重最高的鱼饵。只改已有字段。
  function huntFish(fishId) {
    const plan = huntPlan(fishId);
    if (!plan.ok) return { ok: false, msg: plan.msg };
    const f = fishById.get(fishId);
    if (!state.unlocked[f.b]) {
      return { ok: false, needUnlock: true, biomeId: f.b, msg: `${plan.fish.biomeName} 还没解锁，先去地图页解锁。` };
    }
    const go = gotoBiome(f.b);
    if (!go.ok) return go;
    if (plan.best.baitId && plan.best.baitId !== state.bait && plan.best.chance > 0) {
      const pickBait = selectBait(plan.best.baitId);
      if (pickBait.ok) plan.switchedBait = true;
    }
    // 换图后重新计算一次，横幅显示的就是当前真实配置
    const after = huntPlan(fishId);
    plan.after = after;
    let msg = `已切到 ${plan.fish.biomeName}${plan.switchedBait ? `，换上 ${after.best.baitName}` : ''}。`;
    if (after.best.chance <= 0) {
      msg += after.needBaits.length
        ? ` 当前鱼饵钓不到这一档，需要 ${after.needBaits.join(' / ')}。`
        : ' 当前鱼饵钓不到这一档，先换覆盖该稀有度的鱼饵。';
    }
    return {
      ok: true,
      fish: plan.fish,
      plan: after,
      switchedBait: Boolean(plan.switchedBait),
      msg,
    };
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
    return {
      strength: Math.floor(Math.max(0, t.strength) * (1 + b.strengthBp / 10000)),
      intelligence: Math.floor(Math.max(0, t.intelligence)),
      luck: Math.floor(Math.max(0, t.luck) * (1 + b.luckBp / 10000)),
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
    // 集齐该图全部鱼种的永久加成（V3.2.7），与专精加成叠加
    const collBp = state.collections && state.collections[biomeId] ? COLLECTION_BONUS_BP : 0;
    return {
      xpBp: xpBp + collBp,
      goldBp: goldBp + collBp,
      level: Number.isFinite(minLevel) ? minLevel : 0,
      collBp,
    };
  }

  // 专精进度：同一稀有度的任意鱼都计入（原版是玩家手动把鱼篓里的鱼投进专精目标，
  // 静态版等价为自动投入）。目标鱼仍作为「重点鱼」展示，不再限制只有它才能推进。
  // 沿用原版「单稀有度不能领先该图最低等级 3 级」的限制，避免只刷普通鱼把天赋点刷爆。
  function addMasteryProgress(fishDef, qty) {
    const node = masteryNode(fishDef.b);
    const rarity = fishDef.r;
    const entry = node[rarity];
    if (!entry) return null;
    let minLv = Infinity;
    for (const r of MASTERY_RARITIES) minLv = Math.min(minLv, (node[r] && node[r].lv) || 0);
    if (entry.lv >= minLv + 3) return null;
    entry.prog += qty;
    let completed = 0;
    let need = masteryRequired(rarity, entry.lv);
    while (entry.prog >= need && entry.lv < 60 && entry.lv < minLv + 3) {
      entry.prog -= need;
      entry.lv += 1;
      completed += 1;
      need = masteryRequired(rarity, entry.lv);
    }
    // 到达领先上限后不再累积，避免「差一点却永远不动」
    if (entry.lv >= minLv + 3) entry.prog = Math.min(entry.prog, need);
    return completed ? { rarity, completed, lv: entry.lv } : null;
  }

  // ================= 每日专精任务（V3.2.7）=================
  // 每天从「已解锁水域 × 普通~史诗」里抽一条目标鱼，钓够数量给 1 点专精点。
  // 用「日期 + 存档创建时间」做哈希，同一天刷新页面拿到的是同一条，不会刷任务。
  function pickDailyTarget(nowMs) {
    const unlocked = unlockedSet();
    const pool = [];
    for (const bid of unlocked) {
      for (const r of DAILY_RARITIES) {
        const list = fishPool.get(bid + ':' + r) || [];
        for (const f of list) pool.push(f);
      }
    }
    if (!pool.length) return null;
    const key = `${chinaDate(nowMs)}|${state.createdAt || 0}`;
    const idx = Math.floor(firstPrngRoll(key) * pool.length) % pool.length;
    return pool[idx];
  }

  function ensureDailyQuest(nowMs) {
    const key = chinaDate(nowMs);
    if (state.dailyQuest && state.dailyQuest.key === key && fishById.has(state.dailyQuest.fishId)) {
      return state.dailyQuest;
    }
    const tgt = pickDailyTarget(nowMs);
    if (!tgt) { state.dailyQuest = null; return null; }
    state.dailyQuest = {
      key,
      fishId: tgt.id,
      name: tgt.n,
      rarity: tgt.r,
      biomeId: tgt.b,
      need: DAILY_NEED[tgt.r] || 20,
      prog: 0,
      done: false,
      doneAt: 0,
    };
    save();
    return state.dailyQuest;
  }

  // 每钓到一条鱼就推进一次；完成后立刻结算 1 点专精点
  function progressDailyQuest(fishId, qty) {
    const q = state.dailyQuest;
    if (!q || q.done || q.fishId !== fishId || qty <= 0) return null;
    q.prog = Math.min(q.need, q.prog + qty);
    if (q.prog < q.need) return null;
    q.done = true;
    q.doneAt = Date.now();
    state.talentExtra = (state.talentExtra || 0) + DAILY_REWARD_POINTS;
    state.tally.dailyQuestDone = (state.tally.dailyQuestDone || 0) + 1;
    return { name: q.name, rarity: q.rarity, points: DAILY_REWARD_POINTS, biomeId: q.biomeId };
  }

  function dailyQuestPublic(nowMs) {
    const q = ensureDailyQuest(nowMs);
    if (!q) return null;
    const def = fishById.get(q.fishId);
    const biome = biomeById.get(q.biomeId);
    return {
      key: q.key, fishId: q.fishId, name: q.name, rarity: q.rarity,
      biomeId: q.biomeId, biomeName: biome ? biome.name : '',
      need: q.need, prog: q.prog, done: q.done, doneAt: q.doneAt,
      price: def ? def.p : 0,
      desc: def ? def.d : '',
      points: DAILY_REWARD_POINTS,
      totalDone: state.tally.dailyQuestDone || 0,
      endsAt: periodInfoFor('daily', nowMs).endsAt,
    };
  }

  // ================= 收藏奖励（V3.2.7）=================
  // 集齐一张图的全部鱼种 → 一次性遗物 + 该图永久金币/经验加成 + 专属称号
  function collectionState() {
    return D.biomes.map((b, i) => {
      const pool = fishByBiome.get(b.id) || [];
      const rec = state.collections[b.id];
      return {
        id: b.id, name: b.name, index: i,
        got: discoveredByBiome(b.id),
        total: pool.length,
        unlocked: Boolean(state.unlocked[b.id]),
        done: Boolean(rec),
        at: rec ? Number(rec.at) || 0 : 0,
        relics: COLLECTION_RELICS_STEP * (i + 1),
        bonusBp: COLLECTION_BONUS_BP,
      };
    });
  }

  // 只在「刚发现一个新鱼种」时调用，代价是遍历该图鱼种表（最多两百来条）
  function checkCollection(biomeId) {
    if (!biomeId || state.collections[biomeId]) return null;
    const pool = fishByBiome.get(biomeId) || [];
    if (!pool.length) return null;
    if (discoveredByBiome(biomeId) < pool.length) return null;
    const idx = D.biomes.findIndex((b) => b.id === biomeId);
    const relics = COLLECTION_RELICS_STEP * (Math.max(0, idx) + 1);
    state.collections[biomeId] = { at: Date.now(), relics };
    state.relics += relics;
    state.tally.relicsTotal = (state.tally.relicsTotal || 0) + relics;
    const b = biomeById.get(biomeId);
    return { id: biomeId, name: b ? b.name : biomeId, relics, bonusBp: COLLECTION_BONUS_BP, title: 'collect_' + biomeId };
  }

  // 旧档补发：一次性扫全部地图（只在 load 时跑一次）
  function checkCollections() {
    const out = [];
    for (const b of D.biomes) {
      const got = checkCollection(b.id);
      if (got) out.push(got);
    }
    return out;
  }

  function collectionTitles() {
    const out = [];
    for (const b of D.biomes) {
      if (!state.collections[b.id]) continue;
      out.push({ id: 'collect_' + b.id, name: b.name + '全图鉴', from: '集齐本图鱼种', collect: true });
    }
    return out;
  }

  // 称号 id → 名字（内置称号查表，收藏称号按图名拼）
  function titleName(id) {
    if (!id) return null;
    const t = TITLE_BY_ID.get(id);
    if (t) return t.name;
    if (String(id).indexOf('collect_') === 0) {
      const b = biomeById.get(String(id).slice(8));
      return b ? b.name + '全图鉴' : null;
    }
    return null;
  }

  // ================= 自动出售（V3.2.7）=================
  // level = N 表示「稀有度索引 < N 的鱼获直接按卖价折算金币，不进鱼篓」。
  // 图鉴、专精、鱼获数照常累计，只是省掉手动清理低阶鱼的动作。
  function setAutoSell(level) {
    const n = Math.max(0, Math.min(RARITY_ORDER.length, Math.floor(Number(level) || 0)));
    state.autoSell = n;
    save();
    if (n === 0) return { ok: true, msg: '自动出售已关闭，所有鱼获进鱼篓。', level: n };
    const names = RARITY_ORDER.slice(0, n).map((r) => RARITY_NAME[r]).join('、');
    return { ok: true, msg: `自动出售已开启：${names}及以下直接折算金币。`, level: n };
  }

  // ================= 传奇鱼获（V3.2.7）=================
  function legendPublic() {
    return state.legend.map((x) => {
      const b = biomeById.get(x.biomeId);
      return Object.assign({}, x, { biomeName: b ? b.name : '未知水域' });
    });
  }

  function clearLegend() {
    state.legend = [];
    save();
    return { ok: true, msg: '传奇鱼获记录已清空。' };
  }

  // ---------- 抛竿 ----------
  function currentWeather(nowMs) {
    return weatherFor(state.biome, nowMs || Date.now());
  }

  // 档位按水域在地图里的序号提升：越深的水越容易开到银箱 / 金箱
  function pickChestTier(biomeId, randFn) {
    const idx = Math.max(0, D.biomes.findIndex((b) => b.id === biomeId));
    const pGold = 5 + idx * 2;
    const pSilver = 20 + idx;
    const r = (typeof randFn === 'function' ? randFn() : Math.random()) * 100;
    if (r < pGold) return CHEST_TIERS[2];
    if (r < pGold + pSilver) return CHEST_TIERS[1];
    return CHEST_TIERS[0];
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
      const refill = baitRefillOf(bait.id);
      const refillOn = refill.on;
      const refillQty = refill.qty;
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
        baitFallback = { from, to: 'bait_basic', gold: s.gold };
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
      const tier = pickChestTier(s.biome, rand);
      result.chests = 1;
      result.chestMult = tier.mult;
      result.chestTier = tier.id;
      result.chestName = tier.name;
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

    // 统计页：累计产出与分水域 / 分稀有度产出
    t.totalGold += r.gold;
    t.totalExp += r.exp;
    t.activeMs += CAST_INTERVAL_MS;
    if (r.biomeId) {
      t.biomeGold[r.biomeId] = (t.biomeGold[r.biomeId] || 0) + r.gold;
      t.biomeExp[r.biomeId] = (t.biomeExp[r.biomeId] || 0) + r.exp;
    }
    // 稀有度分布只统计鱼获，避免把遗物 / 宝箱 / 装备算进去
    if (r.fish) {
      t.rarityFish[r.rarity] = (t.rarityFish[r.rarity] || 0) + r.quantity;
      if (r.biomeId) t.biomeFish[r.biomeId] = (t.biomeFish[r.biomeId] || 0) + r.quantity;
    }

    if (r.fish) {
      const f = r.fish;
      const prevQty = s.fish[f.id] || 0;
      const prevValue = s.fishValue[f.id];
      // 旧存档没有累计价值时，用基础单价补齐已有库存
      const base = prevValue == null ? f.p * prevQty : prevValue;
      const unit = r.unitSell || f.p;
      const firstTime = (s.codex[f.id] || 0) === 0;

      // 鱼获对比：是否首次发现 / 单次数量最多 / 单条售价最高
      const prevBest = s.fishBest[f.id];
      const bestQty = prevBest && Number(prevBest.qty) > 0 ? prevBest.qty : 0;
      const bestUnit = prevBest && Number(prevBest.unit) > 0 ? prevBest.unit : 0;
      const badges = [];
      if (firstTime) badges.push('first');
      if (!firstTime && r.quantity > bestQty) badges.push('qty');
      if (!firstTime && unit > bestUnit) badges.push('unit');
      s.fishBest[f.id] = {
        qty: Math.max(bestQty, r.quantity),
        unit: Math.max(bestUnit, unit),
        first: (prevBest && prevBest.first) || Date.now(),
        times: ((prevBest && prevBest.times) || 0) + 1,
      };
      r.badges = badges;

      // 自动出售：稀有度低于阈值的不进鱼篓，直接按卖价折算金币
      const sellNow = (s.autoSell || 0) > RARITY_ORDER.indexOf(f.r);
      if (sellNow) {
        const gain = unit * r.quantity;
        s.fish[f.id] = prevQty;
        s.fishValue[f.id] = base;
        s.gold += gain;
        r.autoSold = { gold: gain, qty: r.quantity };
        t.autoSoldGold = (t.autoSoldGold || 0) + gain;
        t.autoSoldCount = (t.autoSoldCount || 0) + r.quantity;
      } else {
        s.fish[f.id] = prevQty + r.quantity;
        s.fishValue[f.id] = base + unit * r.quantity;
      }

      s.codex[f.id] = (s.codex[f.id] || 0) + r.quantity;
      s.totalFish += r.quantity;
      const m = addMasteryProgress(f, r.quantity);
      if (m) r.mastery = m;
      if (f.r === 'legendary') t.firstLegendary = 1;
      if (f.r === 'mythic') t.firstMythic = 1;
      if (f.r === 'exotic') t.firstExotic = 1;
      if (f.r === 'arcane') t.firstArcane = 1;
      if (!s.history.best || RARITY_ORDER.indexOf(f.r) > RARITY_ORDER.indexOf(s.history.best.rarity)) {
        s.history.best = { id: f.id, name: f.n, rarity: f.r, at: Date.now() };
      }
      // 每日专精任务进度（只认目标鱼）
      const dq = progressDailyQuest(f.id, r.quantity);
      if (dq) r.dailyQuest = dq;
      // 传奇鱼获留档：神话及以上记下时间与水域，可在成就页回看
      if (RARITY_ORDER.indexOf(f.r) >= LEGEND_MIN_RARITY) {
        s.legend.unshift({
          id: f.id, name: f.n, rarity: f.r,
          biomeId: r.biomeId || '', at: Date.now(),
          qty: r.quantity, unit,
        });
        if (s.legend.length > LEGEND_MAX) s.legend.length = LEGEND_MAX;
      }
      // 集齐该图全部鱼种 → 收藏奖励（只在发现新鱼种时检查，避免每杆都遍历鱼种表）
      if (firstTime) {
        const coll = checkCollection(r.biomeId);
        if (coll) r.collection = coll;
      }
    }
    if (r.gear) {
      s.gear.push(r.gear);
      s.totalGear += 1;
      // 自动装备：槽位空且属性更好时提示（不自动替换，保留玩家决策）
    }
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
    // 收藏奖励称号（集齐某张图的全部鱼种）
    for (const t of collectionTitles()) if (!out.some((x) => x.id === t.id)) out.push(t);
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
    // 专精点来源：地图专精每升 1 级 1 点（原版）+ 每日专精任务 / 收藏奖励给的额外点数（V3.2.7）
    const fromMastery = masteryTotalLevels();
    const fromQuest = Math.max(0, state.talentExtra || 0);
    const earned = fromMastery + fromQuest;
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
    return {
      earned, spent, available, fromMastery, fromQuest,
      resetGold: TALENT_RESET_GOLD, resetRelics: TALENT_RESET_RELICS,
      list,
    };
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

  // 批量卖：ids 为鱼 id 数组，qty 为每种卖多少（不传则全卖）
  function sellFishMany(ids, qty) {
    const s = state;
    if (!Array.isArray(ids) || !ids.length) return { ok: false, msg: '没有选中任何鱼。' };
    let gold = 0; let count = 0; let kinds = 0;
    for (const id of ids) {
      const def = fishById.get(id);
      const have = s.fish[id] || 0;
      if (!def || !have) continue;
      const n = Math.min(have, qty || have);
      const stack = fishStackValue(id);
      const gain = n >= have ? stack : Math.round((stack * n) / have);
      s.fish[id] = have - n;
      s.fishValue[id] = Math.max(0, stack - gain);
      gold += gain;
      count += n;
      kinds += 1;
    }
    if (!kinds) return { ok: false, msg: '选中的鱼篓已经空了。' };
    s.gold += gold;
    s.tally.npcSold += count;
    save();
    return { ok: true, msg: `卖出 ${kinds} 种 · ${fmt(count)} 条，获得 ${fmt(gold)} 金币。`, gold, count, kinds };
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
    const bag = state.baits[id] || { qty: 0, auto: false, autoQty: 100 };
    // 零库存但开着自动补货（全局或本行）且金币够，也能换上：下一杆会先补货再钓
    const refill = baitRefillOf(id);
    const canRefill = refill.on && state.gold >= def.price * refill.qty;
    const empty = !def.unlimited && !(bag.qty > 0);
    if (empty && !canRefill) return { ok: false, msg: `${def.name} 数量为 0，先买一些或开启自动补货。` };
    state.bait = id;
    save();
    return {
      ok: true,
      msg: `换上 ${def.name}${empty ? '（已开启自动补货，下一杆会先补货）' : ''}。`,
    };
  }

  // 补货规则：全局补饵优先；未开启时才看该鱼饵自己的开关。结算与追猎共用，避免两处判断不一致。
  function baitRefillOf(id) {
    const bag = state.baits[id] || { qty: 0, auto: false, autoQty: 100 };
    const gAuto = state.baitAuto || { on: false, qty: 100 };
    return {
      on: Boolean(gAuto.on || bag.auto),
      qty: Math.max(1, (gAuto.on ? gAuto.qty : bag.autoQty) || 100),
    };
  }

  function setAutoRefill(id, onOff, qty) {
    const baitId = id || state.bait;
    const def = baitById.get(baitId);
    if (!def || def.unlimited) return { ok: false, msg: '基础饵无需补货。' };
    const bag = state.baits[baitId] || { qty: 0, auto: false, autoQty: 100 };
    bag.auto = onOff;
    if (qty) bag.autoQty = Math.max(1, qty);
    state.baits[baitId] = bag;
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

  // 批量分解：按 id 一次处理多件，只写一次存档。
  // 已装备的装备直接跳过（戒指占 ring1 / ring2 之一），不会动 state.equipped。
  function sellGearMany(ids) {
    if (!Array.isArray(ids) || !ids.length) return { ok: false, msg: '没有选中任何装备。' };
    const want = new Set(ids);
    const worn = new Set(Object.values(state.equipped).filter(Boolean));
    let gold = 0;
    let count = 0;
    let skipped = 0;
    state.gear = state.gear.filter((g) => {
      if (!want.has(g.id)) return true;
      if (worn.has(g.id)) { skipped += 1; return true; }
      gold += GEAR_SELL[g.rarity] || 0;
      count += 1;
      return false;
    });
    if (!count) {
      return { ok: false, msg: '选中的装备里没有可分解的（已装备的会跳过）。' };
    }
    state.gold += gold;
    save();
    return {
      ok: true,
      gold, count, skipped,
      msg: `分解 ${fmt(count)} 件装备，获得 ${fmt(gold)} 金币${skipped ? `；${fmt(skipped)} 件已装备已跳过` : ''}。`,
    };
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
    // 原版第 3/5/7 天给的是实物装备宝箱（魔法 / 神话 / 奥术），进背包、可自己开
    state.gold += reward.gold;
    state.relics += reward.relics;
    state.fragments += reward.fragments;
    let chestId = null;
    if (reward.chest) {
      chestId = { '魔法宝箱': 'magic', '神话宝箱': 'mysterious', '奥术宝箱': 'arcane' }[reward.chest] || null;
      if (chestId) state.chestBag[chestId] = (state.chestBag[chestId] || 0) + 1;
    }
    state.checkin.last = t;
    state.checkin.cycle = cycle;
    save();
    return {
      ok: true, cycle, reward, chestId,
      msg: `第 ${cycle} 天签到：金币 +${fmt(reward.gold)}，遗物 +${fmt(reward.relics)}，碎片 +${fmt(reward.fragments)}${chestId ? `，${reward.chest} ×1（已放进商店页宝箱柜）` : ''}。`,
    };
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
      const chest = normalizeChestBag(parsed.chestBag, parsed.chestPity, parsed.chestBought);
      state.chestBag = chest.bag; state.chestPity = chest.pity; state.chestBought = { date: today(), counts: chest.bought };
      state.tally.autoSoldCount = (parsed.tally && parsed.tally.autoSoldCount) || 0;
      state.tally.autoSoldGold = (parsed.tally && parsed.tally.autoSoldGold) || 0;
      state.tally.dailyQuestDone = (parsed.tally && parsed.tally.dailyQuestDone) || 0;
      state.dailyQuest = normalizeDailyQuest(parsed.dailyQuest);
      state.talentExtra = Math.max(0, Math.floor(Number(parsed.talentExtra) || 0));
      state.collections = parsed.collections && typeof parsed.collections === 'object' ? parsed.collections : {};
      state.autoSell = normalizeAutoSell(parsed.autoSell);
      state.fishBest = parsed.fishBest && typeof parsed.fishBest === 'object' ? parsed.fishBest : {};
      state.legend = normalizeLegend(parsed.legend);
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
    MASTERY_RARITIES, CHECKIN_REWARDS, CHEST_TIERS, pickChestTier,
    fishById, fishPool, fishByBiome, biomeById, rodById, baitById, weatherById,
    get state() { return state; },
    stats, statsOverview, effectiveStats, masteryNode, masteryRequired, masteryTargetFish, masteryBonus,
    weatherFor, currentWeather, fishRarityProbabilities, categoryProbabilities,
    maximumFishQuantity, computeRareFishHardPity, gearStatsAtLevel, gearUpgradeCost, qualityStarsFor,
    gearSellValue: (rarity) => GEAR_SELL[rarity] || 0,
    load, save, on, settle, startRun, stopRun, rename, normalizeName,
    sellFish, sellFishMany, buyRod, equipRod, upgradeRod, rodUpgradeCostFor, buyBait, selectBait, setAutoRefill, setBaitAuto, baitRefillOf,
    sellGearMany,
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
    // 装备宝箱（原版实物开箱）
    CHEST_DEFS, ARCANE_CHEST_HARD_PITY, CHEST_CURRENCY_NAME, chestPublic, buyChest, openChest,
    // 杂项
    chinaDate, unlockedSet, discoveredTotal, discoveredByBiome, rodTotalLevels,
    // V3.2.7：每日专精任务 / 收藏奖励 / 自动出售 / 传奇鱼获
    DAILY_NEED, DAILY_RARITIES, COLLECTION_BONUS_BP, LEGEND_MIN_RARITY,
    ensureDailyQuest, dailyQuestPublic, progressDailyQuest,
    collectionState, checkCollection, collectionTitles, titleName,
    normalizeAutoSell, setAutoSell, legendPublic, clearLegend,
    // V3.2.8：图鉴追猎（按权重估算单杆概率，一键换图换饵）
    huntPlan, huntFish,
  };
})();
