/* 奥术摸鱼大师 · 文字版 V3.0 —— 仪表盘界面层
 * 只负责渲染与交互，所有数值仍由 engine.js 计算。 */
(function () {
  'use strict';

  const A = window.ARC;
  const D = A.D;
  const $ = (id) => document.getElementById(id);
  const screenEl = $('screen');
  const tabsEl = $('tabs');
  const sideEl = $('sidepanel');
  const dockEl = $('dock');
  const toastEl = $('toast');

  // ---------- 文本工具 ----------
  function esc(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }
  const num = (n) => Number(n || 0).toLocaleString('en-US');
  function cn(n) {
    n = Number(n || 0);
    if (n < 10000) return num(n);
    if (n < 1e8) {
      const v = n / 1e4;
      return (v >= 100 ? Math.round(v) : v.toFixed(v >= 10 ? 1 : 2).replace(/\.0+$/, '')) + '万';
    }
    const v = n / 1e8;
    return (v >= 100 ? Math.round(v) : v.toFixed(2).replace(/\.0+$/, '')) + '亿';
  }
  function dur(ms) {
    if (ms < 0) ms = 0;
    const m = Math.floor(ms / 60000);
    const h = Math.floor(m / 60);
    if (h > 0) return `${h}小时${m % 60}分`;
    if (m > 0) return `${m}分`;
    return `${Math.max(0, Math.floor(ms / 1000))}秒`;
  }
  const RN = (r) => A.RARITY_NAME[r] || r;
  const RI = (r) => A.RARITY_ORDER.indexOf(r);
  const pct = (a, b) => (b > 0 ? Math.min(100, (a / b) * 100) : 0);
  // V3.2.8：把单杆概率压成短标签，极小概率不显示成 0%
  const chanceLabel = (p) => !p || p <= 0 ? '0%' : p < 0.0001 ? '<0.01%' : (p * 100).toFixed(p < 0.01 ? 2 : 1) + '%';

  // ---------- 程序化鱼形徽章 ----------
  // 1122 种鱼不可能配 1122 张照片（体积、版权、离线都不允许），所以按鱼 id 做哈希，
  // 生成一条「只属于这条鱼」的 SVG 剪影：体型、尾鳍开角、背鳍高度、花纹数量都由哈希决定，
  // 颜色由稀有度决定。同一 id 每次渲染完全一致，不加载任何图片，断网也能看。
  function hashStr(str) {
    const text = String(str);
    let h = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function fishArt(f, cls) {
    let seed = hashStr((f && f.id) || 'arcane');
    const next = (n) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed % n;
    };
    const cx = 25;
    const cy = 24;
    const rx = 11 + next(5);          // 11~15：身体半长
    const ry = 6 + next(5);           // 6~10：身体半高
    const tail = 6 + next(5);         // 6~10：尾鳍长度
    const dorsal = 3 + next(6);       // 3~8：背鳍高度
    const eyeR = (1.3 + next(3) * 0.2).toFixed(1);
    const spots = next(4);
    const headX = (cx + rx * 0.62).toFixed(1);
    const eyeY = (cy - ry * 0.28).toFixed(1);
    const body = `M${cx - rx},${cy} C${cx - rx},${cy - ry} ${(cx + rx * 0.35).toFixed(1)},${cy - ry} ${cx + rx},${cy} ` +
      `C${(cx + rx * 0.35).toFixed(1)},${cy + ry} ${cx - rx},${cy + ry} ${cx - rx},${cy} Z`;
    const tailPath = `M${cx - rx + 2},${cy} L${(cx - rx - tail).toFixed(1)},${(cy - tail * 0.85).toFixed(1)} ` +
      `L${(cx - rx - tail * 0.5).toFixed(1)},${cy} L${(cx - rx - tail).toFixed(1)},${(cy + tail * 0.85).toFixed(1)} Z`;
    const dorsalPath = `M${(cx - rx * 0.45).toFixed(1)},${(cy - ry * 0.78).toFixed(1)} ` +
      `Q${(cx - rx * 0.15).toFixed(1)},${cy - ry - dorsal} ${(cx + rx * 0.3).toFixed(1)},${(cy - ry * 0.68).toFixed(1)} Z`;
    const pelvicPath = `M${(cx - rx * 0.05).toFixed(1)},${(cy + ry * 0.78).toFixed(1)} ` +
      `Q${(cx + rx * 0.12).toFixed(1)},${cy + ry + dorsal * 0.55} ${(cx + rx * 0.38).toFixed(1)},${(cy + ry * 0.62).toFixed(1)} Z`;
    const gill = `M${(cx + rx * 0.42).toFixed(1)},${(cy - ry * 0.6).toFixed(1)} ` +
      `Q${(cx + rx * 0.26).toFixed(1)},${cy} ${(cx + rx * 0.42).toFixed(1)},${(cy + ry * 0.6).toFixed(1)}`;
    let dots = '';
    for (let i = 0; i < spots; i += 1) {
      const dx = (cx - rx * 0.5 + (rx * 1.1 * (i + 1)) / (spots + 1)).toFixed(1);
      const dy = (cy + (i % 2 === 0 ? -1 : 1) * ry * 0.32).toFixed(1);
      dots += `<circle class="fa-spot" cx="${dx}" cy="${dy}" r="1.1"/>`;
    }
    const rarity = (f && f.r) || 'common';
    return `<svg class="fish-art r-${rarity}${cls ? ' ' + cls : ''}" viewBox="0 0 48 48" aria-hidden="true" focusable="false">` +
      `<path class="fa-fin" d="${tailPath}"/>` +
      `<path class="fa-fin" d="${dorsalPath}"/>` +
      `<path class="fa-fin" d="${pelvicPath}"/>` +
      `<path class="fa-fill" d="${body}"/>` +
      `<path class="fa-line" d="${gill}"/>` +
      `<circle class="fa-eye" cx="${headX}" cy="${eyeY}" r="${eyeR}"/>` +
      dots +
      '</svg>';
  }

  // 时间戳 → 「2026-12-12 10:43」，传奇鱼获列表用
  function when(ts) {
    if (!ts) return '—';
    const d = new Date(ts);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  // ---------- 视图状态 ----------
  const view = {
    tab: 'fish', codexBiome: null, confirmReset: false,
    questPeriod: 'daily', achCat: 'all', achOnlyClaimable: false,
    shopQty: { relic: 1, fragment: 1, frag: 1 },
    chestQty: 1,
    chestCur: {},
    drawerOpen: false,
    // V3.2.6：图鉴 / 鱼篓的筛选、排序与多选状态
    codexRarity: 'all',
    codexQuery: '',
    codexLimit: 60,
    bagSort: 'rarity',
    bagQuery: '',
    bagLimit: 60,
    bagSel: new Set(),
    bagMulti: false,
    // V3.3.0：装备批量分解（与鱼篓多选同一套交互）
    gearSel: new Set(),
    gearMulti: false,
    gearSort: 'rarity',
    gearLimit: 60,
    // V3.2.8：当前追猎目标（只存在内存里，不写存档）
    huntFishId: null,
    // V3.2.7：清空传奇鱼获的二次确认
    confirmLegend: false,
  };
  const feedBuffer = [];       // {type:'catch',r} | {type:'sys',text,cls}
  let latestItem = null;
  let fishDom = null;
  let sideDom = null;
  let toastTimer = null;

  function toast(msg, ok = true) {
    toastEl.textContent = msg;
    toastEl.className = 'toast show' + (ok ? '' : ' bad');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.className = 'toast'; }, 2400);
  }

  // ---------- 改名弹窗 ----------
  function openRename() {
    const modal = $('rename-modal');
    const input = $('rename-input');
    if (!modal || !input) return;
    input.value = A.state.name || '潮汐旅人';
    modal.hidden = false;
    input.focus();
    input.select();
  }
  function closeRename() {
    const modal = $('rename-modal');
    if (modal) modal.hidden = true;
  }
  function saveRename() {
    const input = $('rename-input');
    if (!input) return;
    const res = A.rename(input.value);
    toast(res.msg, res.ok);
    if (res.ok) {
      closeRename();
      updateHud();
    }
  }

  // ---------- 水边行囊（钓鱼途中换图 / 换饵 / 换竿 / 换装备） ----------
  function openPack() {
    const modal = $('pack-modal');
    if (!modal) return;
    modal.hidden = false;
    renderPack();
  }
  function closePack() {
    const modal = $('pack-modal');
    if (modal) modal.hidden = true;
  }
  function packGroup(title, hint, items) {
    if (!items.length) return '';
    return `<div class="pack-group">
      <div class="pack-head"><span>${title}</span><small>${hint}</small></div>
      <div class="pack-items">${items.join('')}</div>
    </div>`;
  }
  function renderPack() {
    const body = $('pack-body');
    if (!body) return;
    const p = A.watersidePublic();
    const running = p.running;

    const biomes = p.biomes.map((b) => `<button class="pack-item${b.cur ? ' cur' : ''}" data-act="packgo" data-id="${b.id}" ${b.cur ? 'disabled' : ''}>
      <span class="pi-name">${esc(b.name)}</span>
      <span class="pi-meta">${b.cur ? '当前水域' : '前往'}</span>
    </button>`);

    const baits = p.baits.map((b) => {
      const stock = b.unlimited ? '∞' : '×' + num(b.qty);
      const can = b.unlimited || b.qty > 0;
      return `<button class="pack-item${b.cur ? ' cur' : ''}" data-act="packbait" data-id="${b.id}" ${b.cur || !can ? 'disabled' : ''}>
        <span class="pi-name">${esc(b.name)}</span>
        <span class="pi-meta">${stock}${b.cur ? ' · 使用中' : can ? '' : ' · 无库存'}</span>
      </button>`;
    });

    const rods = p.rods.map((r) => `<button class="pack-item${r.cur ? ' cur' : ''}" data-act="packrod" data-id="${r.id}" ${r.cur ? 'disabled' : ''}>
      <span class="pi-name">${esc(r.name)}</span>
      <span class="pi-meta">Lv${r.level}${r.cur ? ' · 使用中' : ''}</span>
    </button>`);

    const gear = p.gear.length
      ? p.gear.map((g) => `<button class="pack-item" data-act="packgear" data-id="${g.id}">
          <span class="pi-name r-${g.rarity}">${esc(g.name)}${g.level ? ' +' + g.level : ''}</span>
          <span class="pi-meta">${A.SLOT_NAME[g.slot] || ''}位 · 换上</span>
        </button>`)
      : ['<span class="pack-empty">还没有装备，去「鱼篓」页开箱。</span>'];

    body.innerHTML =
      (running ? '' : '<p class="pack-note">现在没有在钓鱼，也可以在这里预先配置。</p>') +
      packGroup('水域', running ? '下一杆生效' : '出发前选择', biomes) +
      packGroup('鱼饵', '换饵立即生效', baits) +
      packGroup('鱼竿', '换竿立即生效', rods) +
      packGroup('装备', '自动填入空位', gear);
  }

  // ---------- 主题 / 抽屉 ----------
  const THEME_KEY = 'arcane-theme';
  const NAV_KEY = 'arcane-nav-collapsed';
  function currentTheme() {
    return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  }
  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    const meta = document.querySelector('meta[name="theme-color"]');
    // 与 index.html 首屏脚本保持一致，避免地址栏颜色跳变
    if (meta) meta.setAttribute('content', t === 'light' ? '#EEF5F6' : '#101B25');
    const btn = $('theme-btn');
    if (btn) {
      btn.innerHTML = ic(t === 'light' ? 'moon' : 'sun');
      btn.setAttribute('aria-label', t === 'light' ? '切换到深色主题' : '切换到浅色主题');
    }
  }
  function toggleTheme() {
    const next = currentTheme() === 'light' ? 'dark' : 'light';
    try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* 忽略 */ }
    applyTheme(next);
    toast(next === 'light' ? '已切换到浅色主题' : '已切换到深色主题', true);
  }
  function applyDrawer() {
    document.body.classList.toggle('drawer-open', view.drawerOpen);
    const scrim = $('scrim');
    if (scrim) scrim.hidden = !view.drawerOpen;
    const btn = $('menu-btn');
    if (btn) btn.innerHTML = ic(view.drawerOpen ? 'close' : 'menu');
  }
  function toggleDrawer(force) {
    view.drawerOpen = typeof force === 'boolean' ? force : !view.drawerOpen;
    applyDrawer();
  }
  function toggleNav() {
    const collapsed = document.documentElement.classList.toggle('nav-collapsed');
    try { localStorage.setItem(NAV_KEY, collapsed ? '1' : '0'); } catch (e) { /* 忽略 */ }
    tabsSig = '';
    renderTabs();
  }

  // ---------- HUD ----------
  function updateHud() {
    const s = A.state;
    const eff = A.effectiveStats();
    const need = A.LEVEL_EXP(s.level);
    const expP = pct(s.exp, need);

    const nameEl = $('h-name');
    if (nameEl) nameEl.textContent = s.name || '潮汐旅人';
    $('h-level').textContent = 'Lv.' + num(s.level);
    $('h-exp').textContent = `${cn(s.exp)} / ${cn(need)}`;
    $('h-expbar').style.width = expP.toFixed(1) + '%';
    $('h-exp-pct').textContent = Math.floor(expP) + '%';
    $('h-gold').textContent = cn(s.gold);
    $('h-relics').textContent = cn(s.relics);
    $('h-fragments').textContent = cn(s.fragments);
    $('h-points').textContent = num(s.unspent);
    const pointBox = $('hcard-points');
    if (pointBox) {
      pointBox.classList.toggle('attention', s.unspent > 0);
      pointBox.title = s.unspent > 0 ? `有 ${num(s.unspent)} 点未分配` : '没有未分配属性点';
    }

    const status = $('h-status');
    if (status) {
      status.textContent = s.run ? '在线垂钓中' : '离线待机';
      const box = status.closest('.res');
      if (box) box.classList.toggle('busy', Boolean(s.run));
    }

    $('h-attrs').innerHTML =
      `力 <em>${num(eff.strength)}</em>　智 <em>${num(eff.intelligence)}</em>` +
      `　运 <em>${num(eff.luck)}</em>　耐 <em>${num(eff.endurance)}</em>`;

    const biome = A.biomeById.get(s.biome);
    const { weather, endsAt } = A.currentWeather();
    $('h-where').textContent = `${biome.name} · ${weather.name}（${weather.effect}，剩 ${dur(endsAt - Date.now())}）`;

    const rod = A.rodById.get(s.rod);
    const rodLv = (s.rods[s.rod] && s.rods[s.rod].level) || 1;
    const bait = A.baitById.get(s.bait);
    const bag = s.baits[s.bait];
    $('h-gearline').textContent =
      `竿 ${rod.name} Lv${rodLv} · 饵 ${bait.name} ${bait.unlimited ? '∞' : num((bag && bag.qty) || 0)}`;

    const d = new Date();
    $('clock').textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

    const titleEl = $('h-title');
    if (titleEl) {
      const tn = s.title ? A.titleName(s.title) : null;
      if (tn) { titleEl.textContent = tn; titleEl.hidden = false; }
      else { titleEl.hidden = true; }
    }

    renderTabs();
    renderDock();
    updateFab();
  }

  // ---------- 轻量 SVG 线性图标系统 ----------
  // 统一 24 视窗、1.8 线宽、currentColor，不引入任何外部依赖。
  const ICONS = {
    fish: '<path d="M2.5 12c3.2-5 7.7-7 11.5-7 3 0 5 2 6 4l2 3-2 3c-1 2-3 4-6 4-3.8 0-8.3-2-11.5-7Z"/><circle cx="16.2" cy="10.4" r="1.05"/><path d="M6.2 8.6 4.2 6M6.2 15.4 4.2 18"/>',
    map: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Z"/><path d="M9 3v15M15 6v15"/>',
    clipboard: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3.4A1.4 1.4 0 0 1 10.4 2h3.2A1.4 1.4 0 0 1 15 3.4V4"/><path d="M8.5 10h7M8.5 14h7M8.5 18h4.5"/>',
    backpack: '<path d="M6.5 9a5.5 5.5 0 0 1 11 0v10a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2V9Z"/><path d="M9.5 9V7a2.5 2.5 0 0 1 5 0v2"/><path d="M6.5 14h11"/><rect x="10" y="16" width="4" height="5" rx="1"/>',
    shield: '<path d="M12 2.5 4.5 5.5v5.8c0 4.6 3.1 8 7.5 10.2 4.4-2.2 7.5-5.6 7.5-10.2V5.5L12 2.5Z"/><path d="m9 12 2 2 4-4"/>',
    rod: '<path d="M3.5 20.5 17 6"/><path d="M14 4h6v6"/><path d="M17 7c-.6 4.2-3.6 7.2-7.4 8.2"/><circle cx="9.4" cy="15.4" r="1"/>',
    bait: '<path d="m12 2.5 8.5 4.7v9.6L12 21.5l-8.5-4.7V7.2L12 2.5Z"/><path d="m3.5 7.2 8.5 4.7 8.5-4.7M12 11.9v9.6"/>',
    chart: '<path d="M3 20.5h18"/><rect x="5" y="12" width="3" height="6.5" rx="1"/><rect x="10.5" y="7" width="3" height="11.5" rx="1"/><rect x="16" y="10" width="3" height="8.5" rx="1"/><path d="m5 11.5 5.5-4.5 5.5 2.5 5-5.5"/>',
    book: '<path d="M12 6.5c-2-1.6-4.6-2.1-8-2.1v13.2c3.4 0 6 .5 8 2.1 2-1.6 4.6-2.1 8-2.1V4.4c-3.4 0-6 .5-8 2.1Z"/><path d="M12 6.5v13.2"/>',
    trophy: '<path d="M8 3.5h8v5a4 4 0 0 1-8 0v-5Z"/><path d="M8 5.5H5.2v1.8A3 3 0 0 0 8 10M16 5.5h2.8v1.8A3 3 0 0 1 16 10"/><path d="M12 12.5v4M9 20.5h6M10 16.5h4"/>',
    gem: '<path d="M6 3h12l3 6-9 12L3 9l3-6Z"/><path d="M3 9h18M9 3 6 9l6 12 6-12-3-6"/>',
    store: '<path d="M4 9h16l-1.2-5H5.2L4 9Z"/><path d="M4 9v10.5h16V9"/><path d="M9.5 19.5v-6h5v6"/>',
    more: '<circle cx="5" cy="12" r="1.35" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.35" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.35" fill="currentColor" stroke="none"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19 13.6a1.5 1.5 0 0 0 .3 1.7l.1.1-2 2-.1-.1a1.5 1.5 0 0 0-1.7-.3 1.5 1.5 0 0 0-.9 1.4V21h-2.8v-.1A1.5 1.5 0 0 0 10.9 19.5a1.5 1.5 0 0 0-1.7.3l-.1.1-2-2 .1-.1a1.5 1.5 0 0 0 .3-1.7 1.5 1.5 0 0 0-1.4-.9H6v-2.8h.1A1.5 1.5 0 0 0 7.5 10.9a1.5 1.5 0 0 0-.3-1.7l-.1-.1 2-2 .1.1a1.5 1.5 0 0 0 1.7.3 1.5 1.5 0 0 0 .9-1.4V6h2.8v.1a1.5 1.5 0 0 0 .9 1.4 1.5 1.5 0 0 0 1.7-.3l.1-.1 2 2-.1.1a1.5 1.5 0 0 0-.3 1.7 1.5 1.5 0 0 0 1.4.9H21v2.8h-.1a1.5 1.5 0 0 0-1.4.9Z"/>',
    panel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/><path d="m15.5 9-3 3 3 3"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    // V3.2.6：提示音开关 / 存档导出
    soundOn: '<path d="M4 9.5h3L12 5v14l-5-4.5H4Z"/><path d="M16 8.6a4.6 4.6 0 0 1 0 6.8"/><path d="M18.7 6a8.2 8.2 0 0 1 0 12"/>',
    soundOff: '<path d="M4 9.5h3L12 5v14l-5-4.5H4Z"/><path d="m16.5 9.5 4 5M20.5 9.5l-4 5"/>',
    download: '<path d="M12 3v11"/><path d="m8 10.5 4 4 4-4"/><path d="M4 17.5V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-1.5"/>',
  };
  function ic(name) {
    return '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      (ICONS[name] || ICONS.more) + '</svg>';
  }

  // ---------- 导航 ----------
  const NAV = [
    { group: '钓鱼世界', items: [
      { id: 'fish', label: '钓鱼', ico: 'fish' },
      { id: 'map', label: '地图', ico: 'map' },
      { id: 'quest', label: '任务', ico: 'clipboard' },
      { id: 'bag', label: '鱼篓', ico: 'backpack' },
      { id: 'gear', label: '装备', ico: 'shield' },
    ] },
    { group: '养成系统', items: [
      { id: 'rod', label: '鱼竿', ico: 'rod' },
      { id: 'bait', label: '鱼饵', ico: 'bait' },
      { id: 'shop', label: '遗物商店', ico: 'store' },
      { id: 'stats', label: '属性', ico: 'chart' },
      { id: 'codex', label: '图鉴', ico: 'book' },
      { id: 'ach', label: '成就', ico: 'trophy' },
    ] },
    { group: '其他', items: [
      { id: 'more', label: '更多', ico: 'more' },
    ] },
  ];
  const DOCK = [
    { id: 'fish', label: '钓鱼', ico: 'fish' },
    { id: 'map', label: '地图', ico: 'map' },
    { id: 'quest', label: '任务', ico: 'clipboard' },
    { id: 'bag', label: '鱼篓', ico: 'backpack' },
    { id: 'gear', label: '装备', ico: 'shield' },
  ];
  const TABS = NAV.reduce((out, g) => out.concat(g.items), []);

  // 徽标里的任务/成就数比较重，缓存起来，按需刷新（HUD 每 250ms 会调 renderTabs）
  const badgeCache = { quest: '', ach: '' };
  function refreshBadges() {
    let done = 0;
    const q = A.questsPublic();
    for (const p of A.QUEST_PERIODS) done += q[p].completed;
    badgeCache.quest = done > 0 ? String(done) : '';
    const claimable = A.achievementsPublic().claimable;
    badgeCache.ach = claimable > 0 ? String(claimable) : '';
  }
  function badges() {
    const s = A.state;
    const fishCount = Object.values(s.fish).reduce((a, n) => a + (n > 0 ? n : 0), 0);
    return {
      bag: fishCount > 0 ? (fishCount > 9999 ? '9999+' : String(fishCount)) : '',
      gear: s.gear.length > 0 ? String(s.gear.length) : '',
      stats: s.unspent > 0 ? String(s.unspent) : '',
      quest: badgeCache.quest,
      ach: badgeCache.ach,
      more: s.checkin.last !== A.today() ? 'dot' : '',
    };
  }

  let tabsSig = '';
  function renderTabs() {
    const b = badges();
    const sig = view.tab + '|' + [b.bag, b.gear, b.stats, b.quest, b.ach, b.more].join(',');
    if (sig === tabsSig) return;
    tabsSig = sig;
    const groups = NAV.map((g) => {
      const items = g.items.map((t) => {
        const badge = b[t.id];
        const extra = badge === 'dot'
          ? '<span class="dot"></span>'
          : badge ? `<span class="badge">${badge}</span>` : '';
        return `<button class="tab${view.tab === t.id ? ' on' : ''}" data-act="tab" data-id="${t.id}" title="${t.label}">` +
          `<span class="ico">${ic(t.ico)}</span><span class="label">${t.label}</span>${extra}</button>`;
      }).join('');
      return `<div class="nav-group">${g.group}</div>${items}`;
    }).join('');
    tabsEl.innerHTML =
      `<div class="nav-head"><span>导航菜单</span><button class="collapse-btn" data-act="collapse" title="折叠 / 展开侧栏">${ic('panel')}</button></div>` +
      groups;
  }

  let dockSig = '';
  function renderDock() {
    const sig = view.tab;
    if (sig === dockSig) return;
    dockSig = sig;
    dockEl.innerHTML = DOCK.map((t) =>
      `<button class="dock-item${view.tab === t.id ? ' on' : ''}" data-act="tab" data-id="${t.id}">` +
      `<span class="ico">${ic(t.ico)}</span><span>${t.label}</span></button>`).join('');
  }

  // 顶栏「?」：切到「更多」并把「怎么玩」滚进视野
  function scrollHelp() {
    const el = $('help-panel');
    if (!el) return;
    if (typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'start', behavior: 'smooth' });
      return;
    }
    // 兜底（老浏览器 / 测试环境）：按 offsetTop 直接滚容器
    if (screenEl) screenEl.scrollTop = el.offsetTop - 8;
  }

  function setTab(id, help) {
    view.drawerOpen = false;
    applyDrawer();
    if (view.tab === id) {
      // 已经在当前页：不重建（避免丢掉滚动位置），但仍刷新一次数据
      if (id === 'fish') updateFishBar();
      else render();
      if (help) scrollHelp();
      return;
    }
    view.tab = id;
    fishDom = null;
    sideDom = null;
    tabsSig = '';
    dockSig = '';
    document.body.dataset.tab = id;
    renderTabs();
    renderDock();
    render();
    screenEl.scrollTop = 0;
    if (help) scrollHelp();
  }

  // ---------- 渲染入口 ----------
  // V3.3.0：换 innerHTML 会重置滚动位置。这里统一保存/恢复；
  // 真正切页时由 setTab() 在渲染后显式置 0。
  function setScreenHtml(html) {
    const top = screenEl.scrollTop;
    screenEl.innerHTML = html;
    screenEl.scrollTop = top;
  }

  function render() {
    document.body.dataset.tab = view.tab;
    if (view.tab === 'fish') {
      renderFish();
      renderSide();
      return;
    }
    const map = {
      map: renderMap, bag: renderBag, gear: renderGear, rod: renderRod, bait: renderBait,
      stats: renderStats, quest: renderQuests, ach: renderAch, codex: renderCodex, shop: renderShop, more: renderMore,
    };
    setScreenHtml((map[view.tab] || renderFish)());
    sideEl.innerHTML = '';
    sideDom = null;
  }

  // ---------- 钓获记录 ----------
  const BADGE_LABEL = { first: '首见', qty: '最多', unit: '高价' };
  function badgeHtml(r) {
    let out = '';
    for (const b of r.badges || []) out += `<span class="bdg ${b}" title="${b === 'first' ? '这个鱼种第一次钓到' : b === 'qty' ? '该鱼种单次钓到的最多条数' : '该鱼种单条卖价的新高'}">${BADGE_LABEL[b] || b}</span>`;
    if (r.autoSold) out += '<span class="bdg sold" title="按自动出售规则直接折算成金币">自动卖</span>';
    return out;
  }
  function catchHtml(r) {
    const rc = 'r-' + r.rarity;
    const bc = 'b-' + r.rarity;
    if (r.kind === 'fish') {
      const titan = r.titanUnits && r.titanUnits > A.TITAN_SCALE
        ? `<span class="note">泰坦 ×${(r.titanUnits / A.TITAN_SCALE).toFixed(2)}</span>` : '';
      return `<div class="catch ${bc}"><span class="t ${rc}">${RN(r.rarity)}</span>` +
        `<span class="n ${rc}">${esc(r.fish.n)}${titan}</span>` +
        `<span class="q">×${num(r.quantity)}</span>` +
        `<span class="g">+${num(r.gold)}</span>` +
        `<span class="x">+${num(r.exp)}<u>经验</u></span>` +
        badgeHtml(r) +
        (r.forcedPity ? '<span class="note">保底</span>' : '') + '</div>';
    }
    if (r.kind === 'relic') {
      return `<div class="catch ${bc}"><span class="t ${rc}">遗物</span><span class="n">遗物</span>` +
        `<span class="q">×${num(r.relics)}</span><span class="g">+${num(r.gold)}</span>` +
        `<span class="x">+${num(r.exp)}<u>经验</u></span></div>`;
    }
    if (r.kind === 'chest') {
      const tier = r.chestTier || 'wood';
      return `<div class="catch ${bc}"><span class="t ${rc}">宝箱</span><span class="n chest-${tier}">${esc(r.chestName || '金币宝箱')}</span>` +
        `<span class="q">×${num(r.chests)}</span><span class="g">+${num(r.gold)}</span>` +
        `<span class="x">×${r.chestMult} 倍</span></div>`;
    }
    if (r.kind === 'gear') {
      const g = r.gear;
      const st = Object.entries(g.stats).filter(([, v]) => v > 0)
        .map(([k, v]) => `${A.STAT_NAME[k].slice(0, 1)}+${v}`).join(' ');
      return `<div class="catch ${bc}"><span class="t ${rc}">${r.chestOpen ? '开箱' : '装备'}</span>` +
        `<span class="n ${rc}">${esc(g.name)} <span class="gsub">${A.SLOT_NAME[g.slot]}·${'★'.repeat(g.stars)} ${st}</span></span>` +
        `<span class="g">+${num(r.gold)}</span><span class="x">+${num(r.exp)}<u>经验</u></span></div>`;
    }
    return '';
  }
  function sysHtml(text, cls) {
    return `<div class="catch sys ${cls || ''}"><span class="n">${text}</span></div>`;
  }
  function itemHtml(item) {
    return item.type === 'catch' ? catchHtml(item.r) : sysHtml(item.text, item.cls);
  }

  function pushFeed(item) {
    feedBuffer.push(item);
    while (feedBuffer.length > 140) feedBuffer.shift();
    if (item.type === 'catch') {
      latestItem = item.r;
      updateLatest();
    }
    if (view.tab !== 'fish' || !fishDom) return;
    const wrap = document.createElement('div');
    wrap.innerHTML = itemHtml(item);
    const child = wrap.firstElementChild;
    if (!child) return;
    const nearBottom = fishDom.feed.scrollHeight - fishDom.feed.scrollTop - fishDom.feed.clientHeight < 120;
    fishDom.feed.appendChild(child);
    while (fishDom.feed.childElementCount > 140) fishDom.feed.removeChild(fishDom.feed.firstElementChild);
    if (nearBottom) fishDom.feed.scrollTop = fishDom.feed.scrollHeight;
  }

  // 鱼饵用尽 / 自动补货 / 金币不足：在线与离线结算共用，避免离线分支漏掉提示
  function pushBaitNotices(results) {
    const fell = results.find((r) => r.baitFallback);
    if (fell) {
      const from = A.baitById.get(fell.baitFallback.from);
      pushFeed({ type: 'sys', text: `※ ${from ? from.name : '鱼饵'}用尽，已切回基础饵`, cls: 'bad' });
    }
    const refill = results.find((r) => r.baitAutoRefill);
    if (refill) {
      const b = A.baitById.get(refill.baitAutoRefill.baitId);
      const gAuto = A.state.baitAuto || { on: false };
      const why = gAuto.on ? '全局补饵' : '自动补货';
      pushFeed({ type: 'sys', text: `※ ${why} ${b.name} ×${num(refill.baitAutoRefill.qty)}（${num(b.price * refill.baitAutoRefill.qty)} 金）` });
    }
    // 开着补货但金币不够：明确告知为什么掉回基础饵（全局与单饵同规则）
    if (fell && !refill) {
      const from = A.baitById.get(fell.baitFallback.from);
      const r = from ? A.baitRefillOf(from.id) : null;
      // 离线结算期间金币会增长，用掉回当时的金币判断才准确
      const goldAt = typeof fell.baitFallback.gold === 'number' ? fell.baitFallback.gold : A.state.gold;
      if (r && r.on && from && !from.unlimited && goldAt < from.price * r.qty) {
        pushFeed({
          type: 'sys',
          text: `※ 金币不足 ${cn(from.price * r.qty)}，无法补 ${num(r.qty)} 个 ${from.name}`,
          cls: 'bad',
        });
      }
    }
  }

  function pushResults(results) {
    let ups = 0;
    const mastery = [];
    let best = null;
    for (const r of results) {
      pushFeed({ type: 'catch', r });
      if (r.levelUps) ups += r.levelUps;
      if (r.mastery) mastery.push(r.mastery);
      // 神话（6）及以上：提示音 + 标题闪烁，挂后台也能注意到
      if (RI(r.rarity) >= 6 && (!best || RI(r.rarity) > RI(best.rarity))) best = r;
      if (RI(r.rarity) >= 5 && view.tab !== 'fish') {
        const nm = r.kind === 'fish' ? r.fish.n : r.kind === 'gear' ? r.gear.name : '遗物';
        toast(`★ ${RN(r.rarity)}　${nm}`, true);
      }
    }
    if (best) {
      const nm = best.kind === 'fish' ? best.fish.n : best.kind === 'gear' ? best.gear.name : '遗物';
      flashTitle(nm, RN(best.rarity));
      playChime(RI(best.rarity) >= 7 ? 'mythic' : 'rare');
    }
    if (ups) pushFeed({ type: 'sys', text: `▲ 升级！Lv.${num(A.state.level)}，属性点 +${num(ups * 3)}`, cls: 'good' });
    for (const m of mastery) pushFeed({ type: 'sys', text: `专精 · ${RN(m.rarity)} 升至 Lv${m.lv}`, cls: 'good' });
    // V3.2.7：每日专精任务完成 / 集齐某图全部鱼种
    const doneDaily = results.find((r) => r.dailyQuest);
    if (doneDaily) {
      pushFeed({ type: 'sys', text: `每日专精完成 · ${doneDaily.dailyQuest.name}，专精点 +${doneDaily.dailyQuest.points}`, cls: 'good' });
      toast(`每日专精完成，专精点 +${doneDaily.dailyQuest.points}`, true);
    }
    const doneColl = results.find((r) => r.collection);
    if (doneColl) {
      pushFeed({
        type: 'sys',
        text: `集齐 ${doneColl.collection.name} 全图鉴！遗物 +${num(doneColl.collection.relics)}，该图金币 / 经验永久 +${(doneColl.collection.bonusBp / 100).toFixed(0)}%`,
        cls: 'good',
      });
      toast(`★ 集齐 ${doneColl.collection.name} 全图鉴`, true);
      playChime('mythic');
    }
    pushBaitNotices(results);
    updateHud();
    updateSideStats();
  }

  // ---------- 钓鱼主页 ----------
  function buildFish() {
    const s = A.state;
    const eff = A.effectiveStats();
    const biome = A.biomeById.get(s.biome);
    const { weather, endsAt } = A.currentWeather();
    const bonus = A.masteryBonus(s.biome);
    const rod = A.rodById.get(s.rod);
    const rodLv = (s.rods[s.rod] && s.rods[s.rod].level) || 1;
    const bait = A.baitById.get(s.bait);
    const bag = s.baits[s.bait];
    const xpPct = Math.round((weather.xp - 1) * 100);

    setScreenHtml(`
      <section class="panel fishing-main">
        <div class="fish-top">
          <div class="fish-map">
            <span class="fish-map-name" id="w-map">${esc(biome.name)}</span>
            <button class="btn sm ghost" data-act="pack" title="钓鱼途中也能换图、换饵、换竿、换装备">行囊</button>
          </div>
          <div class="fish-weather">
            <div class="fish-weather-item"><span class="k">天气</span><b id="w-name">${esc(weather.name)}</b></div>
            <div class="fish-weather-item"><span class="k">经验加成</span><b class="accent" id="w-xp">${xpPct >= 0 ? '+' : ''}${xpPct}%</b></div>
            <div class="fish-weather-item"><span class="k">剩余</span><b class="gold" id="w-left">${dur(endsAt - Date.now())}</b></div>
          </div>
        </div>
        <p class="fish-intro" id="fish-intro">在 <b>${esc(biome.name)}</b> 垂钓：每 6 秒自动抛一杆，钓到的鱼进鱼篓，卖出换金币，再解锁更深的水域与更好的竿饵。</p>
        <div class="fish-run">
          <button class="btn primary" id="runbtn" data-act="toggleRun">开始钓鱼</button>
          <div class="runmeta" id="runmeta"></div>
          <span class="auto-round" id="run-round"></span>
        </div>
        <div class="bar"><i id="runbar"></i></div>
        <div class="status-strip compact" id="fish-status"></div>
        <div class="fish-meta">
          <div class="fish-gearline">
            <span>竿 <b id="f-gear">${esc(rod.name)} Lv${rodLv}</b></span>
            <span>饵 <b id="f-bait">${esc(bait.name)} ${bait.unlimited ? '∞' : '×' + num((bag && bag.qty) || 0)}</b></span>
            <span>专精 <b id="f-mastery">Lv${bonus.level}</b></span>
            <span id="f-mastery-bonus">金币 <b>+${(bonus.goldBp / 100).toFixed(1)}%</b> · 经验 <b>+${(bonus.xpBp / 100).toFixed(1)}%</b></span>
            <span class="fish-actions">
              <button class="btn sm ghost" data-act="tab" data-id="rod">竿</button>
              <button class="btn sm ghost" data-act="tab" data-id="bait">饵</button>
              <button class="btn sm ghost" data-act="tab" data-id="stats">属性</button>
            </span>
          </div>
          <div class="fish-attrs-line">
            <span title="力量：决定单杆鱼获的数量上限，每跨过一个阈值 +1 条"><em>力</em> <b id="f-str">${num(eff.strength)}</b></span>
            <span title="智力：提升经验倍率（每 100 点 +1 倍，上限 10 倍），并小幅提升单杆金币"><em>智</em> <b id="f-int">${num(eff.intelligence)}</b></span>
            <span title="运气：提升高稀有度权重，幸运越高越容易出传说及以上"><em>运</em> <b id="f-luk">${num(eff.luck)}</b></span>
            <span title="耐力：决定一轮的杆数（max(100, 耐力×2)），并小幅提升单杆金币"><em>耐</em> <b id="f-end">${num(eff.endurance)}</b></span>
          </div>
        </div>
      </section>
      <details class="panel track-panel" id="track-panel" open>
        <summary><span>专精追踪</span><small id="track-head">—</small></summary>
        <div id="track-body"></div>
      </details>
      <details class="panel history" open>
        <summary><span>钓获记录</span><small>最近 140 条</small></summary>
        <div class="feed" id="feed" role="log" aria-live="polite" aria-relevant="additions" aria-label="钓获记录"></div>
      </details>`);

    fishDom = {
      feed: $('feed'), btn: $('runbtn'), meta: $('runmeta'), bar: $('runbar'),
      round: $('run-round'), status: $('fish-status'), wName: $('w-name'),
      wXp: $('w-xp'), wLeft: $('w-left'), wMap: $('w-map'),
      mastery: $('f-mastery'), gear: $('f-gear'), bait: $('f-bait'),
      str: $('f-str'), int: $('f-int'), luk: $('f-luk'), end: $('f-end'),
      trackHead: $('track-head'), trackBody: $('track-body'),
    };
    const frag = document.createDocumentFragment();
    for (const item of feedBuffer) {
      const wrap = document.createElement('div');
      wrap.innerHTML = itemHtml(item);
      if (wrap.firstElementChild) frag.appendChild(wrap.firstElementChild);
    }
    if (!frag.childElementCount) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = '还没有钓到东西。点上面的「开始钓鱼」。';
      frag.appendChild(empty);
    }
    fishDom.feed.appendChild(frag);
    fishDom.feed.scrollTop = fishDom.feed.scrollHeight;
    trackSig = '';
    updateFishBar();
  }

  function renderFish() {
    if (!fishDom || !document.body.contains(fishDom.feed)) buildFish();
    updateFishBar();
  }

  function updateFishBar() {
    if (!fishDom || view.tab !== 'fish') return;
    const s = A.state;
    const eff = A.effectiveStats();
    const biome = A.biomeById.get(s.biome);
    const { weather, endsAt } = A.currentWeather();
    const rod = A.rodById.get(s.rod);
    const rodLv = (s.rods[s.rod] && s.rods[s.rod].level) || 1;
    const bait = A.baitById.get(s.bait);
    const bag = s.baits[s.bait];
    const bonus = A.masteryBonus(s.biome);
    const xpPct = Math.round((weather.xp - 1) * 100);

    fishDom.wMap.textContent = biome.name;
    fishDom.wName.textContent = weather.name;
    fishDom.wName.title = weather.effect || '';
    fishDom.wXp.textContent = `${xpPct >= 0 ? '+' : ''}${xpPct}%`;
    fishDom.wLeft.textContent = dur(endsAt - Date.now());
    fishDom.mastery.textContent = 'Lv' + bonus.level;
    const bonusEl = $('f-mastery-bonus');
    if (bonusEl) {
      bonusEl.innerHTML = `金币 <b>+${(bonus.goldBp / 100).toFixed(1)}%</b> · 经验 <b>+${(bonus.xpBp / 100).toFixed(1)}%</b>`;
    }
    fishDom.gear.textContent = `${rod.name} Lv${rodLv}`;
    fishDom.bait.textContent = `${bait.name} ${bait.unlimited ? '∞' : '×' + num((bag && bag.qty) || 0)}`;
    fishDom.str.textContent = num(eff.strength);
    fishDom.int.textContent = num(eff.intelligence);
    fishDom.luk.textContent = num(eff.luck);
    fishDom.end.textContent = num(eff.endurance);

    if (s.run) {
      const done = s.run.totalCasts - s.run.remaining;
      fishDom.btn.textContent = '收杆结算';
      fishDom.btn.classList.remove('primary');
      fishDom.btn.classList.add('stop');
      fishDom.round.textContent = '';
      fishDom.meta.innerHTML =
        `<b>${num(done)}/${num(s.run.totalCasts)}</b> 杆` +
        ` · <span class="gold">+${num(s.run.gold)}</span> 金` +
        ` · +${num(s.run.exp)} 经验` +
        ` · 鱼 ${num(s.run.fish)} 条` +
        ` · <span class="countdown" title="下一杆倒计时（固定 6 秒一杆）">下一杆 ${Math.max(0, (s.run.nextCastAt - Date.now()) / 1000).toFixed(1)}s</span>`;
      fishDom.bar.style.width = pct(done, s.run.totalCasts) + '%';
      // 状态条只留离线说明；换图 / 换饵统一走地图区那一个「行囊」入口，避免同一弹窗出现三次
      fishDom.status.innerHTML =
        '<span class="status-pill">关掉页面也按 6 秒/杆继续结算</span>';
    } else {
      const total = Math.max(100, eff.endurance * 2);
      fishDom.btn.textContent = '开始钓鱼';
      fishDom.btn.classList.remove('stop');
      fishDom.btn.classList.add('primary');
      fishDom.round.textContent = '';
      fishDom.meta.innerHTML =
        `一轮 <b>${num(total)}</b> 杆 · 耐力 ${num(eff.endurance)}×2 · 每 6 秒/杆 · 离线自动结算`;
      fishDom.bar.style.width = '0%';
      fishDom.status.innerHTML = '<span class="status-pill">还没开始这一轮</span>';
    }
    updateSideStats();
    updateTrack();
  }

  // ---------- 专精追踪（钓鱼页） ----------
  // 一眼看到：当前水域图鉴进度、九档稀有度各自的重点鱼与进度、今天的专精任务。
  let trackSig = '';
  function trackHtml() {
    const s = A.state;
    const bid = s.biome;
    const biome = A.biomeById.get(bid);
    const node = A.masteryNode(bid);
    const pool = A.fishByBiome.get(bid) || [];
    const got = A.discoveredByBiome(bid);
    const dq = A.dailyQuestPublic();
    const minLv = Math.min(...A.MASTERY_RARITIES.map((r) => (node[r] && node[r].lv) || 0));
    const cells = A.MASTERY_RARITIES.map((r) => {
      const e = node[r];
      const need = A.masteryRequired(r, e.lv);
      const tgt = A.masteryTargetFish(bid, r, e.lv);
      const capped = e.lv >= minLv + 3;
      const tip = capped
        ? '该稀有度最多领先本图最低等级 3 级，先把其他稀有度练上来'
        : `重点鱼：${tgt ? tgt.n : '—'}`;
      return `<div class="tk-cell${capped ? ' capped' : ''}" title="${esc(tip)}">
        <div class="tk-top"><span class="tk-r r-${r}">${RN(r)}</span><span class="tk-lv">Lv${e.lv}</span></div>
        <div class="tk-bar"><i class="r-${r}" style="width:${pct(e.prog, need).toFixed(1)}%"></i></div>
        <div class="tk-tgt"><span>${tgt ? esc(tgt.n) : '—'}</span><em>${num(e.prog)}/${num(need)}</em></div>
      </div>`;
    }).join('');
    const daily = dq
      ? `<div class="tk-daily${dq.done ? ' done' : ''}">
          <span class="tk-dk">每日专精</span>
          <span class="tk-dn r-${dq.rarity}">${esc(dq.name)}</span>
          <span class="tk-dm">${esc(dq.biomeName)} · ${RN(dq.rarity)}</span>
          <span class="tk-dbar"><i style="width:${pct(dq.prog, dq.need).toFixed(1)}%"></i></span>
          <span class="tk-dp">${num(dq.prog)}/${num(dq.need)}</span>
          <span class="tk-dr">${dq.done ? '已完成 · 专精点 +1' : `完成 +${dq.points} 专精点`}</span>
        </div>`
      : '<div class="tk-daily"><span class="tk-dm">今天的专精任务还没生成。</span></div>';
    return { head: `${biome.name} · 图鉴 ${got}/${pool.length}`, daily, cells };
  }

  function updateTrack() {
    if (!fishDom || !fishDom.trackBody) return;
    const t = trackHtml();
    const sig = t.head + '|' + t.daily + '|' + t.cells;
    if (sig === trackSig) return;
    trackSig = sig;
    fishDom.trackHead.textContent = t.head;
    fishDom.trackBody.innerHTML = t.daily + `<div class="tk-grid">${t.cells}</div>`;
  }
  function renderSide() {
    if (sideDom && $('latest-catch')) return;
    sideEl.innerHTML = `
      <section class="panel latest-card side-compact">
        <div class="panel-head"><h2>最新鱼获</h2><span class="hint">最近结算</span></div>
        <div id="latest-catch">${latestHtml(latestItem)}</div>
      </section>
      <section class="panel side-summary">
        <div class="side-title">累计统计</div>
        <div class="stat-grid">
          <div class="stat-cell"><span class="k">抛竿</span><span class="v" id="s-casts">0</span></div>
          <div class="stat-cell"><span class="k">鱼获</span><span class="v" id="s-fish">0</span></div>
          <div class="stat-cell"><span class="k">装备</span><span class="v" id="s-gear">0</span></div>
          <div class="stat-cell"><span class="k">宝箱</span><span class="v" id="s-chests">0</span></div>
        </div>
        <div class="side-title">鱼获分类</div>
        <div class="rarity-grid" id="s-rarity"></div>
        <div class="side-title">其他收获</div>
        <div class="harvest-list compact">
          <div class="harvest-item relic"><span>遗物</span><b id="s-relics">0</b></div>
          <div class="harvest-item"><span>碎片</span><b id="s-fragments">0</b></div>
          <div class="harvest-item"><span>已发现鱼种</span><b id="s-codex">0</b></div>
          <div class="harvest-item gold"><span>金币结余</span><b id="s-gold">0</b></div>
        </div>
      </section>`;
    sideDom = {};
    updateLatest();
    updateSideStats();
  }

  function latestHtml(r) {
    if (!r) {
      return '<div class="latest-empty">暂无鱼获</div>';
    }
    const rc = 'r-' + r.rarity;
    const biome = A.biomeById.get(r.biomeId);
    let name = '';
    let meta = '';
    let gains = '';
    if (r.kind === 'fish') {
      name = esc(r.fish.n);
      meta = `${biome ? esc(biome.name) : ''} · ${RN(r.rarity)} · ×${num(r.quantity)}`;
      gains = r.legacy
        ? '<span>历史留档</span>'
        : `<span>+${num(r.gold)} 金币</span><span class="xp">+${num(r.exp)} 经验</span>`;
    } else if (r.kind === 'relic') {
      name = '遗物';
      meta = `${RN(r.rarity)} · ×${num(r.relics)}`;
      gains = `<span>+${num(r.gold)} 金币</span><span class="xp">+${num(r.exp)} 经验</span>`;
    } else if (r.kind === 'chest') {
      name = esc(r.chestName || '金币宝箱');
      meta = `${RN(r.rarity)} · ${name} · ×${r.chestMult} 倍`;
      gains = `<span>+${num(r.gold)} 金币</span>`;
    } else if (r.kind === 'gear') {
      name = esc(r.gear.name);
      meta = `${A.SLOT_NAME[r.gear.slot]} · ${'★'.repeat(r.gear.stars)} · ${RN(r.rarity)}`;
      gains = `<span>+${num(r.gold)} 金币</span><span class="xp">+${num(r.exp)} 经验</span>`;
    }
    const art = r.kind === 'fish' ? fishArt(r.fish, 'latest-art') : '';
    return `<div class="latest-box">
      <div class="latest-tag">${RN(r.rarity)} · ${biome ? esc(biome.name) : '钓获'}</div>
      <div class="latest-head">${art}<div class="latest-name ${rc}">${name}</div></div>
      <div class="latest-meta">${meta}</div>
      <div class="latest-gains">${gains}</div>
    </div>`;
  }
  function updateLatest() {
    if (!sideDom) return;
    const box = $('latest-catch');
    if (box) box.innerHTML = latestHtml(latestItem);
  }
  function updateSideStats() {
    if (!sideDom || view.tab !== 'fish') return;
    const s = A.state;
    const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
    set('s-casts', cn(s.casts));
    set('s-fish', cn(s.totalFish));
    set('s-gear', cn(s.totalGear));
    set('s-chests', cn(s.totalChests));
    set('s-relics', cn(s.relics));
    set('s-fragments', cn(s.fragments));
    set('s-codex', cn(A.discoveredTotal()));
    set('s-gold', cn(s.gold));

    const counts = {};
    for (const [id, n] of Object.entries(s.fish)) {
      if (!n) continue;
      const def = A.fishById.get(id);
      if (!def) continue;
      counts[def.r] = (counts[def.r] || 0) + n;
    }
    const box = $('s-rarity');
    if (box) {
      const total = Object.values(counts).reduce((a, b) => a + b, 0) || 1;
      const parts = A.RARITY_ORDER.filter((r) => counts[r]).map((r) => {
        const share = (counts[r] / total * 100).toFixed(1);
        return `<span class="rarity-chip r-${r}" style="--share:${share}%" title="${RN(r)} ${num(counts[r])} 条 · 占 ${share}%">` +
          `<span>${RN(r)}</span><span>×${cn(counts[r])}</span></span>`;
      });
      box.innerHTML = parts.length ? parts.join('') : '<span class="note">暂无鱼获</span>';
    }
  }

  // ---------- 地图 ----------
  function codexCount(biomeId) {
    let n = 0;
    for (const f of A.fishByBiome.get(biomeId) || []) if ((A.state.codex[f.id] || 0) > 0) n += 1;
    return n;
  }
  function renderMap() {
    const s = A.state;
    const running = Boolean(s.run);
    const rows = D.biomes.map((b, i) => {
      const unlocked = s.unlocked[b.id];
      const cur = s.biome === b.id;
      const lvOk = s.level >= b.lv;
      const goldOk = s.gold >= b.cost;
      const canUnlock = lvOk && goldOk;
      const meta = unlocked
        ? `单杆 ${b.goldMin}–${b.goldMax} 金 · 倍率 ×${b.mult} · 图鉴 ${codexCount(b.id)}/${(A.fishByBiome.get(b.id) || []).length}`
        : `需 Lv${b.lv} · 解锁费 ${cn(b.cost)} 金`;
      const acts = cur
        ? '<span class="state on">当前</span>'
        : unlocked
          ? `<button class="btn sm" data-act="go" data-id="${b.id}">${running ? '换到此处' : '前往'}</button>`
          // 未达标：用虚线边框 + 明确的 title 说明差什么，避免看起来像「坏掉的标签」
          : canUnlock
            ? `<button class="btn sm on" data-act="unlock" data-id="${b.id}">解锁</button>`
            : `<button class="btn sm locked" data-act="unlock" data-id="${b.id}" data-locked="1" disabled title="还差${!lvOk ? ` ${b.lv - s.level} 级` : ''}${!goldOk ? ` ${cn(Math.max(0, b.cost - s.gold))} 金币` : ''}">未达标</button>`;
      return `<div class="row${cur ? ' cur' : ''}">
        <span class="idx">${String(i + 1).padStart(2, '0')}</span>
        <div class="main"><span class="name"${unlocked ? '' : ' style="color:var(--dim)"'}>${esc(b.name)}</span><span class="meta">${meta}</span></div>
        <div class="acts">${acts}</div>
      </div>`;
    }).join('');
    const hint = running ? '钓鱼中也能换图 · 下一杆生效' : '等级与金币双门槛解锁';
    return `<div class="panel"><div class="panel-head"><h2>水域</h2><span class="hint">${hint}</span></div>
      <div class="rows map-rows">${rows}</div></div>`;
  }

  // ---------- 鱼篓 ----------
  function fishList() {
    return Object.entries(A.state.fish)
      .filter(([, n]) => n > 0)
      .map(([id, n]) => ({ def: A.fishById.get(id), n }))
      .filter((x) => x.def)
      .sort((a, b) => RI(b.def.r) - RI(a.def.r) || b.def.p - a.def.p || (a.def.n < b.def.n ? -1 : 1));
  }

  // 鱼篓：按当前排序与搜索过滤
  function bagList() {
    let list = fishList();
    const q = view.bagQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((x) => x.def.n.toLowerCase().includes(q) || RN(x.def.r).includes(q) || x.def.r.includes(q));
    }
    const sorters = {
      rarity: (a, b) => RI(b.def.r) - RI(a.def.r) || b.def.p - a.def.p || (a.def.n < b.def.n ? -1 : 1),
      price: (a, b) => A.fishStackValue(b.def.id) - A.fishStackValue(a.def.id) || RI(b.def.r) - RI(a.def.r),
      qty: (a, b) => b.n - a.n || RI(b.def.r) - RI(a.def.r),
      unit: (a, b) => {
        const ua = a.n > 0 ? A.fishStackValue(a.def.id) / a.n : a.def.p;
        const ub = b.n > 0 ? A.fishStackValue(b.def.id) / b.n : b.def.p;
        return ub - ua || RI(b.def.r) - RI(a.def.r);
      },
    };
    return list.sort(sorters[view.bagSort] || sorters.rarity);
  }

  const BAG_SORTS = [
    ['rarity', '稀有度'],
    ['price', '总价'],
    ['unit', '单价'],
    ['qty', '数量'],
  ];

  // 自动出售设置条（鱼篓页与「更多 → 设置」共用）
  function autoSellBar() {
    const autoLv = A.state.autoSell || 0;
    const opts = [
      [0, '关闭'],
      [1, '≤普通'],
      [2, '≤罕见'],
      [3, '≤精良'],
      [4, '≤稀有'],
    ].map(([lv, label]) =>
      `<button class="btn sm${autoLv === lv ? ' on' : ''}" data-act="autosell" data-n="${lv}">${label}</button>`).join('');
    const autoSold = A.state.tally.autoSoldCount || 0;
    const note = autoLv === 0
      ? '所有鱼获进鱼篓，手动卖。'
      : `低于「${RN(A.RARITY_ORDER[autoLv])}」的鱼获直接折算金币，不进鱼篓；图鉴 / 专精 / 每日任务照常累计。已自动卖出 ${num(autoSold)} 条。`;
    return `<div class="autosell-bar">
      <span class="as-label">自动出售</span>
      <div class="as-opts">${opts}</div>
      <span class="as-note">${note}</span>
    </div>`;
  }

  function renderBag() {
    const all = fishList();
    if (!all.length) {
      return `<div class="panel"><div class="panel-head"><h2>鱼篓</h2></div>
        ${autoSellBar()}
        <div class="empty">鱼篓是空的。去「钓鱼」甩一杆。</div></div>`;
    }
    const list = bagList();
    const totalQty = all.reduce((a, x) => a + x.n, 0);
    const totalGold = all.reduce((a, x) => a + A.fishStackValue(x.def.id), 0);
    const selIds = [...view.bagSel].filter((id) => (A.state.fish[id] || 0) > 0);
    const selQty = selIds.reduce((a, id) => a + (A.state.fish[id] || 0), 0);
    const selGold = selIds.reduce((a, id) => a + A.fishStackValue(id), 0);

    const shown = list.slice(0, view.bagLimit);
    const rows = shown.map((it, i) => {
      const rc = 'r-' + it.def.r;
      const stack = A.fishStackValue(it.def.id);
      const unit = it.n > 0 ? stack / it.n : it.def.p;
      const titan = unit > it.def.p + 0.5 ? '<span class="chip tchip">泰坦</span>' : '';
      const picked = view.bagSel.has(it.def.id);
      const box = view.bagMulti
        ? `<span class="pick"><input type="checkbox" data-act="bagpick" data-id="${it.def.id}"${picked ? ' checked' : ''} aria-label="选择 ${esc(it.def.n)}"></span>`
        : '';
      return `<div class="row bag-row${picked ? ' picked' : ''}" data-ctx="${it.def.id}">
        ${box}
        <span class="idx">${String(i + 1).padStart(2, '0')}</span>
        <div class="main bag-main">
          ${fishArt(it.def, 'bag-art')}
          <div class="bag-text">
            <span class="name ${rc}">${esc(it.def.n)} <span class="chip ${rc}">${RN(it.def.r)}</span>${titan}</span>
            <span class="meta">单价 ${cn(Math.round(unit))} · 合计 <em>${cn(stack)}</em></span>
          </div>
        </div>
        <span class="num">×${num(it.n)}</span>
        <div class="acts">
          <button class="btn sm" data-act="sell" data-id="${it.def.id}" data-n="1">卖1</button>
          <button class="btn sm" data-act="sell" data-id="${it.def.id}" data-n="10">卖10</button>
          <button class="btn sm" data-act="sell" data-id="${it.def.id}" data-n="0">全卖</button>
        </div>
      </div>`;
    }).join('');

    const more = list.length > view.bagLimit
      ? `<div class="panel-actions"><button class="btn sm" data-act="bagmore">再显示 ${Math.min(60, list.length - view.bagLimit)} 种（共 ${list.length} 种）</button></div>`
      : '';
    const empty = list.length === 0
      ? `<div class="empty">没有匹配「${esc(view.bagQuery)}」的鱼。</div>` : '';

    const sortBtns = BAG_SORTS.map(([k, label]) =>
      `<button class="btn sm${view.bagSort === k ? ' on' : ''}" data-act="bagsort" data-id="${k}">${label}</button>`).join('');

    // 自动出售：稀有度低于阈值的鱼获直接折算金币，不进鱼篓
    const autoBar = autoSellBar();

    const selBar = view.bagMulti
      ? `<div class="bag-selbar">
          <span class="note">已选 <b>${selIds.length}</b> 种 · ${num(selQty)} 条 · ${cn(selGold)} 金</span>
          <button class="btn sm" data-act="bagselall">全选当前</button>
          <button class="btn sm" data-act="bagselnone"${selIds.length ? '' : ' disabled'}>清空</button>
          <button class="btn sm on" data-act="bagsell"${selIds.length ? '' : ' disabled'}>卖出选中</button>
        </div>`
      : '';

    return `<div class="panel">
      <div class="panel-head"><h2>鱼篓 · ${num(totalQty)} 条</h2>
        <button class="btn sm" data-act="sellAll">全部卖出 ${cn(totalGold)} 金</button></div>
      <div class="bag-tools">
        <input class="bag-search" id="bag-search" type="search" placeholder="搜索鱼名 / 稀有度" value="${esc(view.bagQuery)}" aria-label="搜索鱼篓">
        <div class="bag-sorts">${sortBtns}</div>
        <button class="btn sm${view.bagMulti ? ' on' : ''}" data-act="bagmulti">${view.bagMulti ? '退出多选' : '多选'}</button>
      </div>
      ${selBar}
      ${autoBar}
      <div class="rows bag-rows">${rows}${empty}</div>${more}
      <p class="note bag-tip">右键任意一行可快速卖 1 / 卖 10 / 全卖，或跳到图鉴查看。</p>
    </div>`;
  }

  // ---------- 装备 ----------
  function gearList() {
    const byLevel = view.gearSort === 'level';
    return A.state.gear.slice().sort((a, b) => byLevel
      ? b.level - a.level || RI(b.rarity) - RI(a.rarity) || b.quality - a.quality
      : RI(b.rarity) - RI(a.rarity) || b.quality - a.quality || b.level - a.level);
  }
  function renderGear() {
    const list = gearList();
    const equipped = A.state.equipped;
    const worn = new Set(Object.values(equipped).filter(Boolean));
    const slots = ['head', 'chest', 'legs', 'boots', 'gloves', 'ring1', 'ring2', 'amulet', 'charm'];
    const slotHtml = slots.map((sl) => {
      const g = list.find((x) => x.id === equipped[sl]);
      const key = sl.replace('1', '').replace('2', '');
      return `<div class="card"><span class="k">${A.SLOT_NAME[key]}${sl === 'ring2' ? '②' : ''}</span>
        <span class="v" style="font-size:13px;${g ? 'color:var(--' + g.rarity + ')' : 'color:var(--faint)'}">
        ${g ? esc(g.name) : '空'}</span></div>`;
    }).join('');
    if (!list.length) {
      return `<div class="panel"><div class="panel-head"><h2>身上</h2></div>
        <div class="cards" style="margin-bottom:12px">${slotHtml}</div>
        <div class="empty">还没有装备。中级及以上鱼饵才有机会钓上装备。</div></div>`;
    }

    const visible = list.slice(0, view.gearLimit);
    const chosen = list.filter((g) => view.gearSel.has(g.id) && !worn.has(g.id));
    const refund = chosen.reduce((a, g) => a + A.gearSellValue(g.rarity), 0);
    const sorts = [['rarity', '稀有度'], ['level', '等级']].map(([k, label]) =>
      `<button class="btn sm${view.gearSort === k ? ' on' : ''}" data-act="gearsort" data-id="${k}">${label}</button>`).join('');
    const tools = `<div class="bag-tools gear-tools">
      <div class="bag-sorts">${sorts}</div>
      <button class="btn sm${view.gearMulti ? ' on' : ''}" data-act="gearmulti">${view.gearMulti ? '退出多选' : '多选'}</button>
    </div>`;
    const selBar = view.gearMulti
      ? `<div class="bag-selbar gear-selbar">
          <span class="note">已选 <b>${num(chosen.length)}</b> 件 · 返还 <b>${cn(refund)}</b> 金</span>
          <button class="btn sm" data-act="gearselall">全选当前</button>
          <button class="btn sm" data-act="gearselnone"${chosen.length ? '' : ' disabled'}>清空</button>
          <button class="btn sm on" data-act="gearsell"${chosen.length ? '' : ' disabled'}>分解选中</button>
        </div>`
      : '';

    const rows = visible.map((g, i) => {
      const isOn = worn.has(g.id);
      const picked = view.gearSel.has(g.id) && !isOn;
      const rc = 'r-' + g.rarity;
      const eff = A.gearStatsAtLevel(g.stats, g.level);
      const st = Object.entries(eff).filter(([, v]) => v > 0)
        .map(([k, v]) => `${A.STAT_NAME[k].slice(0, 1)}+${v}`).join(' ');
      const upCost = g.level >= 10 ? null : A.gearUpgradeCost(g.rarity, g.level);
      const box = view.gearMulti
        ? `<span class="pick"><input type="checkbox" data-act="gearpick" data-id="${g.id}"${picked ? ' checked' : ''}${isOn ? ' disabled' : ''} aria-label="${isOn ? '已装备，不能分解' : '选择这件装备'}"></span>`
        : '';
      return `<div class="row bag-row${picked ? ' picked' : ''}${isOn ? ' cur' : ''}">
        ${box}
        <span class="idx">${String(i + 1).padStart(2, '0')}</span>
        <div class="main">
          <span class="name ${rc}">${esc(g.name)} <span class="chip ${rc}">${RN(g.rarity)}</span>
            <span class="state">${A.SLOT_NAME[g.slot]} · ${'★'.repeat(g.stars)} · +${g.level}</span></span>
          <span class="meta">${st}</span>
        </div>
        <div class="acts">
          ${isOn ? '<span class="state on">已装备</span>'
            : `<button class="btn sm" data-act="equipgear" data-id="${g.id}">穿</button>`}
          <button class="btn sm" data-act="upgear" data-id="${g.id}" ${upCost ? '' : 'disabled'}>
            ${upCost ? '升 ' + cn(upCost) : '满'}</button>
          <button class="btn sm danger" data-act="sellgear" data-id="${g.id}">融 ${cn(A.gearSellValue(g.rarity))}</button>
        </div>
      </div>`;
    }).join('');
    const more = list.length > visible.length
      ? `<div class="panel-actions"><button class="btn sm" data-act="gearmore">再显示 ${Math.min(60, list.length - visible.length)} 件（共 ${list.length} 件）</button></div>`
      : '';

    return `<div class="panel"><div class="panel-head"><h2>身上</h2><span class="hint">在下方列表里点击穿戴</span></div>
        <div class="cards">${slotHtml}</div></div>
      <div class="panel"><div class="panel-head"><h2>装备 · ${list.length} 件</h2><span class="hint">分解返还金币 · 已装备的不会分解</span></div>
        ${tools}${selBar}
        <div class="rows gear-rows">${rows}</div>${more}
      </div>`;
  }

  // ---------- 鱼竿 ----------
  function renderRod() {
    const s = A.state;
    const cur10 = A.rodUpgradeCostFor(s.rod, 10).total;
    const rows = D.rods.map((r, i) => {
      const owned = s.rods[r.id];
      const lv = owned ? owned.level : 0;
      const cur = s.rod === r.id;
      const per = Object.entries(r.per).map(([k, v]) => `${A.STAT_NAME[k].slice(0, 1)}+${v}`).join(' ') || '无属性';
      const maxed = owned && lv >= r.max;
      const up1 = owned && !maxed && r.upCost ? Math.floor(r.upCost * Math.pow(r.growth, lv - 1)) : 0;
      const meta = owned
        ? `${per} / 级 · ${maxed ? '已满级 Lv' + r.max : '升 1 级 ' + cn(up1) + ' 金'}`
        : `购买 ${cn(r.cost)} 金 · 需 Lv${r.lv}`;
      let acts;
      if (!owned) {
        const can = s.level >= r.lv && s.gold >= r.cost;
        acts = `<button class="btn sm${can ? ' on' : ''}" data-act="buyrod" data-id="${r.id}" ${can ? '' : 'disabled'}>买</button>`;
      } else if (cur) {
        acts = '<span class="state on">使用中</span>' +
          (maxed ? '' : `<button class="btn sm" data-act="uprod" data-id="${r.id}" data-n="1">升1</button>
           <button class="btn sm" data-act="uprod" data-id="${r.id}" data-n="10">升10</button>`);
      } else {
        acts = `<button class="btn sm" data-act="equiprod" data-id="${r.id}">换上</button>` +
          (maxed ? '' : `<button class="btn sm" data-act="uprod" data-id="${r.id}" data-n="1">升1</button>`);
      }
      return `<div class="row${cur ? ' cur' : ''}">
        <span class="idx">${String(i + 1).padStart(2, '0')}</span>
        <div class="main">
          <span class="name${owned ? '' : ' unowned'}">${esc(r.name)} <span class="state${owned ? '' : ' locked'}">${owned ? 'Lv' + lv : '未拥有'}</span></span>
          <span class="meta${owned ? '' : ' buy-meta'}">${meta}</span>
        </div>
        <div class="acts">${acts}</div>
      </div>`;
    }).join('');
    return `<div class="panel"><div class="panel-head"><h2>鱼竿</h2>
        <span class="hint">当前竿升 10 级需 ${cn(cur10)} 金</span></div>
      <div class="rows">${rows}</div></div>`;
  }

  // ---------- 鱼饵 ----------
  function renderBait() {
    const s = A.state;
    const gAuto = s.baitAuto || { on: false, qty: 100 };
    const gQty = num(gAuto.qty || 100);
    // 全局开关条：一次设置，所有付费鱼饵通用
    const autoBar = `<div class="bait-auto${gAuto.on ? ' on' : ''}">
      <div class="ba-text">
        <span class="ba-title">全局自动补饵 <span class="state${gAuto.on ? ' on' : ''}">${gAuto.on ? '已开启' : '已关闭'}</span></span>
        <span class="ba-desc">${gAuto.on
          ? `任何付费鱼饵用完，自动买 ${gQty} 个继续用，不会切回基础饵。`
          : '关闭时鱼饵用完会切回基础饵。开启后所有付费鱼饵一次生效。'}</span>
      </div>
      <button class="btn sm${gAuto.on ? ' on' : ''}" data-act="baitauto" data-n="${gAuto.on ? 0 : 1}">
        ${gAuto.on ? '关闭' : '开启'}全局补饵</button>
    </div>`;
    const rows = D.baits.map((b, i) => {
      const bag = s.baits[b.id];
      const cur = s.bait === b.id;
      const range = `${RN(A.RARITY_ORDER[b.min])}–${RN(A.RARITY_ORDER[b.max])}`;
      const extra = [b.relic ? '遗物' : '', b.gear ? '装备' : '', b.chest ? '宝箱' : ''].filter(Boolean).join('/') || '仅鱼';
      const stock = b.unlimited ? '∞' : num((bag && bag.qty) || 0);
      const meta = b.unlimited
        ? `${range} · 幸运 +0 · ${extra}`
        : `单价 ${cn(b.price)} · 幸运 +${num(b.luck)} · ${range} · ${extra}`;
      let acts;
      if (b.unlimited) {
        acts = cur ? '<span class="state on">使用中</span>' : `<button class="btn sm" data-act="usebait" data-id="${b.id}">换上</button>`;
      } else {
        acts = `<button class="btn sm" data-act="buybait" data-id="${b.id}" data-n="10">买10</button>
          <button class="btn sm" data-act="buybait" data-id="${b.id}" data-n="100">买100</button>` +
          (cur ? '<span class="state on">使用中</span>' : `<button class="btn sm" data-act="usebait" data-id="${b.id}" ${(bag && bag.qty) > 0 ? '' : 'disabled'}>换上</button>`) +
          (gAuto.on
            ? `<span class="state on">全局补 ${gQty}</span>`
            : `<button class="btn sm${bag && bag.auto ? ' on' : ''}" data-act="autobait" data-id="${b.id}">自动${bag && bag.auto ? '开' : '关'}</button>`);
      }
      const stockNote = gAuto.on && !b.unlimited
        ? ` · 用完自动补 ${gQty}`
        : (bag && bag.auto ? ' · 自动补 ' + bag.autoQty : '');
      return `<div class="row${cur ? ' cur' : ''}">
        <span class="idx">${String(i + 1).padStart(2, '0')}</span>
        <div class="main">
          <span class="name">${esc(b.name)} <span class="state">库存 ${stock}${stockNote}</span></span>
          <span class="meta">${meta}</span>
        </div>
        <div class="acts">${acts}</div>
      </div>`;
    }).join('');
    return `<div class="panel"><div class="panel-head"><h2>鱼饵</h2>
        <span class="hint">${gAuto.on ? '全局补饵生效中' : '用尽会自动切回基础饵'}</span></div>
      ${autoBar}
      <div class="rows">${rows}</div></div>`;
  }

  // ---------- 任务 ----------
  const PERIOD_LABEL = { daily: '每日', weekly: '每周', monthly: '每月' };
  const CAT_LABEL = {
    fishing: '垂钓', resources: '资源', discovery: '发现', conditions: '天候', exploration: '探索',
  };
  // 每日专精任务卡片（任务页顶部）：每天一条目标鱼，钓够给 1 点专精点
  function dailyQuestCard() {
    const dq = A.dailyQuestPublic();
    if (!dq) return '';
    const pv = pct(dq.prog, dq.need);
    const def = A.fishById.get(dq.fishId);
    const left = Math.max(0, dq.endsAt - Date.now());
    return `<div class="panel dq-panel${dq.done ? ' done' : ''}" id="daily-quest">
      <div class="panel-head"><h2>每日专精任务</h2>
        <span class="hint">${dq.done ? '今天已完成' : `剩余 ${dur(left)}`}</span></div>
      <div class="dq-main">
        ${fishArt(def || { id: dq.fishId, r: dq.rarity }, 'dq-art')}
        <div class="dq-text">
          <span class="dq-name r-${dq.rarity}">${esc(dq.name)} <span class="chip r-${dq.rarity}">${RN(dq.rarity)}</span></span>
          <span class="dq-meta">${esc(dq.biomeName)} · 钓够 ${num(dq.need)} 条 · 完成奖励 <b>专精点 +${dq.points}</b></span>
        </div>
        <span class="dq-num">${num(dq.prog)}/${num(dq.need)}</span>
      </div>
      <div class="dq-bar"><i style="width:${pv.toFixed(1)}%"></i></div>
      <p class="note" style="margin-top:8px">${dq.done
        ? `今天的目标已完成，累计完成 ${num(dq.totalDone)} 次。明天会换一条新的。`
        : '进度按钓到的条数累计，离线结算也算。如果当前鱼饵的稀有度区间不含这条鱼，先换一个覆盖该稀有度的饵。'}</p>
    </div>`;
  }

  function renderQuests() {
    const q = A.questsPublic();
    const p = view.questPeriod;
    const bucket = q[p];
    const left = bucket.endsAt - Date.now();
    const seg = A.QUEST_PERIODS.map((k) => {
      const b = q[k];
      const done = b.completed >= b.total && b.total > 0;
      return `<button class="seg${p === k ? ' on' : ''}${done ? ' done' : ''}" data-act="qperiod" data-id="${k}">` +
        `${PERIOD_LABEL[k]}<em>${b.completed}/${b.total}</em></button>`;
    }).join('');
    const tasks = bucket.tasks.map((t) => {
      const pv = pct(t.prog, t.target);
      const done = t.status !== 'in_progress';
      return `<div class="quest${done ? ' done' : ''}">
        <div class="qhead">
          <span class="qcat">${CAT_LABEL[t.cat] || t.cat}</span>
          <span class="qdesc">${esc(t.desc)}</span>
          <span class="qreward">${t.rel > 0 ? `遗物 +${num(t.rel)}` : ''}</span>
        </div>
        <div class="qbar"><i style="width:${pv.toFixed(1)}%"></i></div>
        <div class="qfoot">
          <span class="qnum">${cn(t.prog)} / ${cn(t.target)}</span>
          <span class="qstate">${done ? '已达成 · 遗物已入账' : Math.floor(pv) + '%'}</span>
        </div>
      </div>`;
    }).join('');
    return `${dailyQuestCard()}
    <div class="panel">
      <div class="panel-head"><h2>任务</h2><span class="hint">完成后奖励自动到账</span></div>
      <div class="segbar">${seg}</div>
      <div class="periodinfo">
        <span>${PERIOD_LABEL[p]}周期 ${bucket.completed}/${bucket.total} 完成</span>
        <span>剩余 ${dur(left)}</span>
      </div>
      <div class="quests">${tasks || '<div class="empty">这个周期还没有任务。</div>'}</div>
      <div class="panel-actions">
        <button class="btn sm" data-act="qreroll" data-id="${p}">重随未完成任务 · ${cn(bucket.cost)} 金</button>
        <span class="note">重随只替换未完成的，已完成的保留</span>
      </div>
    </div>`;
  }

  // ---------- 成就 ----------
  const ACH_CAT_LABEL = {
    fishing: '垂钓', exploration: '探索', collection: '收集', progression: '成长',
    dedication: '坚持', commerce: '同行', competition: '赛事',
  };
  function renderAch() {
    const a = A.achievementsPublic();
    const titles = A.ownedTitles();
    const curTitle = titles.find((t) => t.id === A.state.title);
    const cats = [{ id: 'all', label: '全部' }];
    const seen = new Set();
    for (const it of a.list) {
      if (seen.has(it.cat)) continue;
      seen.add(it.cat);
      cats.push({ id: it.cat, label: ACH_CAT_LABEL[it.cat] || it.cat });
    }
    const chips = cats.map((c) => {
      const n = c.id === 'all' ? a.list.length : a.list.filter((x) => x.cat === c.id).length;
      return `<button class="chipbtn${view.achCat === c.id ? ' on' : ''}" data-act="achcat" data-id="${c.id}">` +
        `${c.label}<em>${n}</em></button>`;
    }).join('');
    let list = a.list;
    if (view.achCat !== 'all') list = list.filter((x) => x.cat === view.achCat);
    if (view.achOnlyClaimable) list = list.filter((x) => x.st === 'claimable');
    const order = { claimable: 0, in_progress: 1, claimed: 2 };
    list = list.slice().sort((x, y) => (order[x.st] - order[y.st]) || (y.p / y.th - x.p / x.th));
    const rows = list.map((it) => {
      const pv = pct(it.p, it.th);
      const cls = it.st === 'claimed' ? ' claimed' : it.st === 'claimable' ? ' claimable' : '';
      const right = it.st === 'claimed'
        ? '<span class="state on">已达成</span>'
        : it.st === 'claimable'
          ? `<button class="btn sm on" data-act="achclaim" data-id="${it.id}">领取${it.rel > 0 ? ' +' + num(it.rel) : ''}</button>`
          : `<span class="state">${Math.floor(pv)}%</span>`;
      const titleTag = it.title ? `<span class="chip tchip">${esc(it.title.name)}</span>` : '';
      return `<div class="ach${cls}">
        <div class="ahead">
          <span class="aname">${esc(it.name)}${titleTag}</span>
          <span class="aright">${right}</span>
        </div>
        <div class="adesc">${esc(it.desc)}</div>
        <div class="abar"><i style="width:${pv.toFixed(1)}%"></i></div>
        <div class="afoot"><span>${cn(it.p)} / ${cn(it.th)}</span>${it.series ? `<span class="faint">系列 ${it.step}/${it.steps}</span>` : ''}</div>
      </div>`;
    }).join('');
    const titleRows = titles.length
      ? titles.map((t) => `<button class="titlechip${t.id === A.state.title ? ' on' : ''}" data-act="title" data-id="${t.id}">${esc(t.name)}</button>`).join('')
      : '<span class="note">达成带称号的成就后，可以在这里佩戴。</span>';
    // 传奇鱼获：神话（6）及以上的钓获留档，可回看时间与水域
    const legend = A.legendPublic();
    const legendRows = legend.length
      ? `<div class="legend-list">${legend.slice(0, 40).map((x) => `<div class="legend-row">
          ${fishArt(A.fishById.get(x.id) || { id: x.id, r: x.rarity }, 'legend-art')}
          <span class="lg-name r-${x.rarity}">${esc(x.name)}</span>
          <span class="lg-tag r-${x.rarity}">${RN(x.rarity)}</span>
          <span class="lg-meta">${esc(x.biomeName)} · ×${num(x.qty)} · ${cn(x.unit)}/条</span>
          <span class="lg-time">${when(x.at)}</span>
        </div>`).join('')}</div>`
      : '<div class="empty">还没有钓到神话及以上的鱼。钓到后会自动记在这里，带时间和水域。</div>';
    return `<div class="panel" id="legend-panel">
      <div class="panel-head"><h2>传奇鱼获</h2>
        <span class="hint">${legend.length ? `神话及以上 · 共 ${num(legend.length)} 条` : '还没有记录'}</span></div>
      ${legendRows}
      ${legend.length ? `<div class="panel-actions"><button class="btn sm${view.confirmLegend ? ' confirm' : ''}" data-act="legendclear">${view.confirmLegend ? '确认清空？再点一次' : '清空记录'}</button></div>` : ''}
    </div>
    <div class="panel">
      <div class="panel-head"><h2>成就 · ${a.claimed}/${a.total}</h2>
        <span class="hint">${a.claimable > 0 ? `${a.claimable} 个可领取` : '暂无可领取'}</span></div>
      <div class="panel-actions">
        <button class="btn sm${a.claimable ? ' on' : ''}" data-act="achall" ${a.claimable ? '' : 'disabled'}>一键领取</button>
        <button class="btn sm${view.achOnlyClaimable ? ' on' : ''}" data-act="achfilter">只看可领取</button>
      </div>
      <div class="chipbar">${chips}</div>
      <div class="achs">${rows || '<div class="empty">没有符合条件的成就。</div>'}</div>
    </div>
    <div class="panel">
      <div class="panel-head"><h2>称号</h2><span class="hint">${curTitle ? '当前：' + esc(curTitle.name) : '未佩戴'}</span></div>
      <div class="titlebar">${titleRows}</div>
      ${curTitle ? '<div class="panel-actions"><button class="btn sm" data-act="title" data-id="">取下称号</button></div>' : ''}
    </div>`;
  }

  // ---------- 属性 / 天赋 ----------
  function renderStats() {
    const s = A.state;
    const st = A.stats();
    const eff = A.effectiveStats();
    const rows = ['strength', 'intelligence', 'luck', 'endurance'].map((k) => {
      const bd = `基础 ${num(st.base[k])} · 竿 ${num(st.rod[k])} · 装 ${num(st.gear[k])}`;
      return `<div class="statrow">
        <span class="nm">${A.STAT_NAME[k]}</span>
        <span class="bd">${bd}</span>
        <span class="tot">${num(st.total[k])}</span>
        <button class="btn sm" data-act="alloc" data-id="${k}" data-n="1" ${s.unspent > 0 ? '' : 'disabled'}>+1点</button>
        <button class="btn sm" data-act="alloc" data-id="${k}" data-n="10" ${s.unspent > 0 ? '' : 'disabled'}>+10点</button>
        <button class="btn sm" data-act="buypoint" data-id="${k}" data-n="1" ${s.gold >= 10000 ? '' : 'disabled'}>买1</button>
      </div>`;
    }).join('');
    return `<div class="panel"><div class="panel-head"><h2>属性</h2>
        <span class="hint">未分配 ${num(s.unspent)} 点 · 买点 1 万金/点</span></div>
      <div class="cards" style="margin-bottom:10px">
        <div class="card"><span class="k">剩余属性点</span><span class="v">${num(s.unspent)}</span></div>
        <div class="card"><span class="k">单杆鱼获上限</span><span class="v">${A.maximumFishQuantity('common', eff.strength)}<small>条（普通鱼）</small></span></div>
        <div class="card"><span class="k">经验倍率</span><span class="v">×${(1 + Math.min(10, eff.intelligence / 100)).toFixed(2)}</span></div>
        <div class="card"><span class="k">单杆金币加成</span><span class="v">+${Math.floor(eff.endurance / 150) * 5 + Math.floor(eff.intelligence / 150) * 5}<small>金</small></span></div>
      </div>
      <div class="rows">${rows}</div>
      <div class="panel-actions">
        <button class="btn danger sm" data-act="resetstats">洗点（1 万金）</button>
        <span class="note">洗点后除耐力 100 外的点数全部返还</span>
      </div></div>
    ${renderTalents()}`;
  }
  function renderTalents() {
    const t = A.talentState();
    const rows = t.list.map((it) => {
      const cur = it.unit === 'bp' ? `+${(it.rank * it.per / 100).toFixed(1)}%` : `+${num(it.rank * it.per)}`;
      const next = it.unit === 'bp' ? `+${((it.rank + 1) * it.per / 100).toFixed(1)}%` : `+${num((it.rank + 1) * it.per)}`;
      const right = it.maxed
        ? '<span class="state on">已满级</span>'
        : `<button class="btn sm${it.canUp ? ' on' : ''}" data-act="talent" data-id="${it.id}" ${it.canUp ? '' : 'disabled'}>升 · ${it.cost} 点</button>`;
      const hint = it.blocked === 'pre' ? `<span class="blocked">需先升 ${esc(it.preName || '')} 到同级</span>`
        : it.blocked === 'points' ? '<span class="blocked">专精点不足</span>' : '';
      return `<div class="talent${it.rank > 0 ? ' has' : ''}">
        <div class="thead">
          <span class="tname">${esc(it.name)}</span>
          <span class="trank">Lv${it.rank}/${it.max}</span>
          <span class="aright">${right}</span>
        </div>
        <div class="tdesc">${esc(it.desc)}</div>
        <div class="tfoot"><span>当前 ${cur}</span>${it.maxed ? '' : `<span class="faint">下一级 ${next}</span>`}${hint}</div>
      </div>`;
    }).join('');
    return `<div class="panel">
      <div class="panel-head"><h2>专精天赋</h2>
        <span class="hint">专精点 ${num(t.available)} 可用 / 共 ${num(t.earned)}</span></div>
      <div class="note" style="margin-bottom:8px">每提升一级地图专精，获得 1 点专精点。已投入 ${num(t.spent)} 点。</div>
      <div class="talents">${rows}</div>
      <div class="panel-actions">
        <button class="btn danger sm" data-act="talentreset">重置天赋 · ${cn(t.resetGold)} 金 + ${num(t.resetRelics)} 遗物</button>
      </div>
    </div>`;
  }

  // ---------- 图鉴 ----------
  // 图鉴鱼列表：已钓到的显示名字与描述，没钓到的显示 ??? 剪影
  function codexFishRows(pool) {
    const s = A.state;
    const q = view.codexQuery.trim().toLowerCase();
    let list = pool;
    if (view.codexRarity !== 'all') list = list.filter((f) => f.r === view.codexRarity);
    if (q) {
      // 搜索时只匹配已解锁的鱼，避免用关键词探测未钓到的鱼名
      list = list.filter((f) => (s.codex[f.id] || 0) > 0 && f.n.toLowerCase().includes(q));
    }
    // 已发现的排前面（先看到自己的收集成果），同组内按稀有度降序
    list = list.slice().sort((a, b) => {
      const ga = (s.codex[a.id] || 0) > 0 ? 1 : 0;
      const gb = (s.codex[b.id] || 0) > 0 ? 1 : 0;
      return gb - ga || RI(b.r) - RI(a.r) || a.p - b.p || (a.n < b.n ? -1 : 1);
    });
    const shown = list.slice(0, view.codexLimit);
    const rows = shown.map((f) => {
      const got = (s.codex[f.id] || 0) > 0;
      const rc = 'r-' + f.r;
      const huntBtn = `<button class="btn sm hunt-btn${view.huntFishId === f.id ? ' on' : ''}" data-act="hunt" data-id="${f.id}" title="切到这条鱼所在水域，并换上当前权重最高的鱼饵">${view.huntFishId === f.id ? '追猎中' : '追猎'}</button>`;
      if (!got) {
        return `<div class="dex-item locked${view.huntFishId === f.id ? ' hunting' : ''}" aria-label="未发现">
          ${fishArt(f, 'dex-art locked')}
          <div class="dex-text">
            <span class="dex-tag ${rc}">${RN(f.r)}</span>
            <span class="dex-name">???</span>
            <span class="dex-desc">还没钓到过这种鱼。</span>
            <span class="dex-meta">未发现 · 价格钓到后解锁</span>
          </div>
          ${huntBtn}
        </div>`;
      }
      const best = s.fishBest && s.fishBest[f.id];
      const bestTxt = best && best.qty > 1 ? ` · 单次最多 ${num(best.qty)} 条` : '';
      return `<div class="dex-item${view.huntFishId === f.id ? ' hunting' : ''}">
        ${fishArt(f, 'dex-art')}
        <div class="dex-text">
          <span class="dex-tag ${rc}">${RN(f.r)}</span>
          <span class="dex-name ${rc}">${esc(f.n)}</span>
          <span class="dex-desc">${esc(f.d || '')}</span>
          <span class="dex-meta">售价 ${cn(f.p)} · 累计 ${num(s.codex[f.id] || 0)} 条${bestTxt}</span>
        </div>
        ${huntBtn}
      </div>`;
    }).join('');
    return { rows, total: list.length, shown: shown.length };
  }

  // V3.2.8：追猎横幅——把图鉴从名单变成「下一竿去哪」的路线图
  function huntBanner() {
    const id = view.huntFishId;
    if (!id) return '';
    const f = A.fishById.get(id);
    const plan = A.huntPlan(id);
    if (!f || !plan.ok) return '';
    const cur = plan.current;
    const best = plan.best;
    // 没钓到过的鱼保持剪影：横幅也不能把名字写出来
    const discovered = (A.state.codex[id] || 0) > 0;
    const name = discovered ? esc(f.n) : '???';
    const noBait = best.chance <= 0;
    const better = !noBait && best.baitId !== cur.baitId && best.chance > cur.chance
      ? ` · 换 ${esc(best.baitName)} 可到 ${chanceLabel(best.chance)}` : '';
    const meta = noBait
      ? `${esc(plan.fish.biomeName)} · 当前 ${esc(cur.baitName)} 钓不到${plan.needBaits.length ? `，需要 ${esc(plan.needBaits.join(' / '))}` : '这一档稀有度，先换覆盖该稀有度的鱼饵'}`
      : `${esc(plan.fish.biomeName)} · ${esc(cur.baitName)} · ${esc(plan.weatherName)} · 同稀有度 ${plan.poolSize} 种均分${better}`;
    // 挑中的饵库存为 0、靠自动补货撑着：明确告诉玩家下一杆会先补货，别以为卡住了
    const refillNote = best.needRefill
      ? `<span class="hb-refill">※ ${esc(best.baitName)} 库存 0，已开自动补货，下一杆会先补 ${num(best.refillQty)} 个再钓</span>` : '';
    return `<div class="hunt-banner${noBait ? ' warn' : ''}">
      <span class="hb-mark" aria-hidden="true">◎</span>
      <div class="hb-main">
        <span class="hb-name">追猎目标：${name} <span class="chip r-${f.r}">${RN(f.r)}</span></span>
        <span class="hb-meta">${meta}</span>
        ${refillNote}
      </div>
      <strong class="hb-pct">${noBait ? '当前鱼饵钓不到' : `每杆约 ${chanceLabel(cur.chance)}`}</strong>
      ${noBait
        ? '<button class="btn sm primary" data-act="tab" data-id="bait">去买饵</button>'
        : '<button class="btn sm primary" data-act="tab" data-id="fish">去钓鱼</button>'}
      <button class="btn sm ghost" data-act="huntclear">取消</button>
    </div>`;
  }

  function renderCodex() {
    const s = A.state;
    const unlocked = D.biomes.filter((b) => s.unlocked[b.id]);
    const bid = view.codexBiome && s.unlocked[view.codexBiome] ? view.codexBiome : s.biome;
    const b = A.biomeById.get(bid);
    const pool = A.fishByBiome.get(bid) || [];
    const node = A.masteryNode(bid);
    const bonus = A.masteryBonus(bid);
    const chips = unlocked.map((x) => `<button class="btn sm${x.id === bid ? ' on' : ''}" data-act="codexBiome" data-id="${x.id}">${esc(x.name)}</button>`).join('');
    const byR = {};
    for (const f of pool) {
      byR[f.r] = byR[f.r] || { total: 0, got: 0 };
      byR[f.r].total += 1;
      if ((s.codex[f.id] || 0) > 0) byR[f.r].got += 1;
    }
    const gotAll = Object.values(byR).reduce((a, x) => a + x.got, 0);
    // 顶部稀有度汇总与下方「鱼种」筛选按钮是同一组数字：不再渲染，避免桌面端重复
    const mrows = A.MASTERY_RARITIES.map((r) => {
      const e = node[r];
      const need = A.masteryRequired(r, e.lv);
      const tgt = A.masteryTargetFish(bid, r, e.lv);
      // 该稀有度是否已经领先到上限（原版规则：最多领先本图最低等级 3 级）
      const minLv = Math.min(...A.MASTERY_RARITIES.map((x) => (node[x] && node[x].lv) || 0));
      const capped = e.lv >= minLv + 3;
      const stateTxt = capped
        ? '<span class="state cap" title="该稀有度最多领先本图最低等级 3 级，先把其他稀有度练上来">等待其他稀有度</span>'
        : `<span class="state">Lv${e.lv}</span>`;
      return `<div class="mrow${capped ? ' capped' : ''}">
        <div class="top"><span class="r-${r}">${RN(r)}</span>
          ${stateTxt}
          <span class="num">${num(e.prog)}/${num(need)}</span>
          <span class="tgt">重点鱼：${tgt ? esc(tgt.n) : '—'}</span></div>
        <div class="mbar"><i style="width:${pct(e.prog, need)}%"></i></div>
      </div>`;
    }).join('');

    // 鱼列表与稀有度筛选
    const { rows: fishRows, total: fishTotal, shown: fishShown } = codexFishRows(pool);
    const rarityChips = ['all', ...A.RARITY_ORDER.filter((r) => byR[r])].map((r) => {
      const label = r === 'all' ? `全部 ${gotAll}/${pool.length}` : `${RN(r)} ${byR[r].got}/${byR[r].total}`;
      return `<button class="btn sm${view.codexRarity === r ? ' on' : ''}" data-act="codexrarity" data-id="${r}">${label}</button>`;
    }).join('');
    const moreFish = fishTotal > fishShown
      ? `<div class="panel-actions"><button class="btn sm" data-act="codexmore">再显示 ${Math.min(60, fishTotal - fishShown)} 条（共 ${fishTotal} 条）</button></div>`
      : '';
    const noFish = fishTotal === 0
      ? `<div class="empty">没有匹配的鱼。${view.codexQuery ? '搜索只覆盖已钓到的鱼。' : ''}</div>` : '';

    return `<div class="panel">
        <div class="panel-head"><h2>图鉴</h2><span class="hint">${esc(b.name)} ${gotAll}/${pool.length}</span></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">${chips}</div>
        ${huntBanner()}
      </div>
      <div class="panel">
        <div class="panel-head"><h2>鱼种</h2><span class="hint">已发现 ${gotAll} / 共 ${pool.length}</span></div>
        <div class="dex-tools">
          <input class="dex-search" id="codex-search" type="search" placeholder="搜索已钓到的鱼名" value="${esc(view.codexQuery)}" aria-label="搜索图鉴">
        </div>
        <div class="dex-filters">${rarityChips}</div>
        <div class="dex-list">${fishRows}${noFish}</div>
        ${moreFish}
        <p class="note" style="margin-top:8px">没钓到的鱼显示为 ???，钓到一次即点亮名字与描述。</p>
      </div>
      <div class="panel">
        <div class="panel-head"><h2>专精 · Lv${bonus.level}</h2>
          <span class="hint">金币 +${(bonus.goldBp / 100).toFixed(1)}% · 经验 +${(bonus.xpBp / 100).toFixed(1)}%${bonus.collBp ? `（含集齐 +${(bonus.collBp / 100).toFixed(0)}%）` : ''}</span></div>
        <div class="rows">${mrows}</div>
        <div class="note" style="margin-top:8px">每完成一档，该水域金币与经验各 +0.5%（神话/奇异/奥秘 +1%）。专精等级取九种稀有度的最小值；该稀有度的任意鱼获都计入进度，单个稀有度最多领先本图最低等级 3 级。每天还有一条专精任务，完成额外给 1 点专精点。</div>
      </div>
      ${renderCollections()}`;
  }

  // 收藏奖励：集齐某张图的全部鱼种 → 遗物 + 该图永久加成 + 专属称号
  function renderCollections() {
    const list = A.collectionState().filter((c) => c.unlocked || c.done);
    const done = list.filter((c) => c.done).length;
    const rows = list.map((c) => {
      const p = pct(c.got, c.total);
      const right = c.done
        ? `<span class="state on" title="集齐于 ${when(c.at)}">已集齐</span>`
        : `<span class="state">${c.got}/${c.total}</span>`;
      return `<div class="coll-row${c.done ? ' done' : ''}">
        <div class="coll-top">
          <span class="coll-name">${esc(c.name)}</span>
          ${right}
        </div>
        <div class="coll-bar"><i style="width:${p.toFixed(1)}%"></i></div>
        <div class="coll-reward">${c.done
          ? `已领取 ${num(c.relics)} 遗物 · 该图金币 / 经验永久 +${(c.bonusBp / 100).toFixed(0)}% · 称号「${esc(c.name)}全图鉴」`
          : `集齐奖励：${num(c.relics)} 遗物 · 该图金币 / 经验永久 +${(c.bonusBp / 100).toFixed(0)}% · 称号「${esc(c.name)}全图鉴」`}</div>
      </div>`;
    }).join('');
    return `<div class="panel" id="collection-panel">
      <div class="panel-head"><h2>收藏奖励 · ${done}/${list.length}</h2><span class="hint">集齐一张图的全部鱼种</span></div>
      <div class="coll-list">${rows || '<div class="empty">解锁地图后这里会列出各图的收集进度。</div>'}</div>
      <p class="note" style="margin-top:8px">集齐后立刻发放，不需要手动领取；称号在「成就 → 称号」里佩戴。</p>
    </div>`;
  }

  // ---------- 遗物商店（原版 shop.ts 数值）----------
  function renderShop() {
    const p = A.shopPublic();
    const b = p.balances;

    // 原版装备宝箱：背包里的实物，可买可开；开箱按权重出装备，奥术有 1500 保底
    const chestCards = A.chestPublic().map((c) => {
      const weights = Object.entries(c.weights)
        .filter(([, w]) => w > 0)
        .sort((a, b2) => A.RARITY_ORDER.indexOf(b2[0]) - A.RARITY_ORDER.indexOf(a[0]))
        .map(([r, w]) => `<span class="r-${r}">${A.RARITY_NAME[r]} ${w / 10}%</span>`).join(' · ');
      const payOpts = c.payments.map((pay) => {
        const cur = view.chestCur[c.id] || pay.currency;
        const afford = (pay.currency === 'gold' ? b.gold : pay.currency === 'relic' ? b.relics : b.fragments) >= pay.price * view.chestQty;
        const soldOut = pay.remaining === 0;
        return `<option value="${pay.currency}" ${cur === pay.currency ? 'selected' : ''}>${pay.name} ${num(pay.price)}${pay.remaining != null ? ` · 今日余 ${num(pay.remaining)}` : ''}</option>`;
      }).join('');
      const canOpen = c.owned > 0;
      const pityText = c.pity ? `<span class="chest-pity">奥秘保底 ${num(c.pity.cur)}/${num(c.pity.max)}（还差 ${num(Math.max(0, c.pity.max - c.pity.cur))} 次必出）</span>` : '';
      return `<div class="chest-card">
        <div class="chest-card-top">
          <span class="chest-icon" aria-hidden="true">◈</span>
          <div class="chest-copy">
            <h3>${esc(c.name)} <b>×${num(c.owned)}</b></h3>
            <p>权重：${weights}</p>
            ${pityText}
          </div>
        </div>
        <div class="chest-actions">
          <select class="qty-sel" data-act="chestcur" data-id="${c.id}" aria-label="${esc(c.name)}货币">
            ${payOpts}
          </select>
          <select class="qty-sel" data-act="chestqty" aria-label="购买数量">
            ${[1, 10, 50, 100].map((n) => `<option value="${n}" ${n === view.chestQty ? 'selected' : ''}>买 ${n}</option>`).join('')}
          </select>
          <button class="btn sm" data-act="buychest" data-id="${c.id}">购买</button>
          <button class="btn sm primary" data-act="openchest" data-id="${c.id}" ${canOpen ? '' : 'disabled'}>开启 ${canOpen ? Math.min(view.chestQty, c.owned) : 0} 个</button>
        </div>
      </div>`;
    }).join('');

    const buffCards = A.SHOP_BUFFS.map((d) => {
      const bal = d.currency === 'fragment' ? b.fragments : b.relics;
      const afford = bal >= d.price;
      const unit = d.currency === 'fragment' ? '碎片' : '遗物';
      const catName = { experience: '经验', strength: '力量', luck: '运气' }[d.cat] || d.cat;
      return `<div class="shop-item">
        <div class="shop-item-top"><span class="shop-item-name">${esc(d.name)}</span><span class="shop-tag ${d.cat}">${catName}</span></div>
        <div class="shop-item-desc">${esc(d.desc)} · ${d.seconds / 60} 分钟</div>
        <div class="shop-item-buy">
          <span class="price ${afford ? '' : 'poor'}">${num(d.price)} ${unit}</span>
          <button class="btn sm primary" data-act="buybuff" data-id="${d.id}" ${afford ? '' : 'disabled'}>购买</button>
        </div>
      </div>`;
    }).join('');

    const active = p.buffs.length
      ? p.buffs.map((x) => `<span class="buff-chip ${x.cat}">${esc(x.name)} · ${dur(x.endsAt - Date.now())}</span>`).join('')
      : '<span class="note">当前无生效中的增益</span>';

    const weeklyRows = p.weekly.map((w) => {
      const isRelic = w.target === 'relic';
      const qty = view.shopQty[w.target];
      const cost = A.weeklyExchangeCost(w.target, w.sold, qty);
      const afford = b.gold >= cost && qty <= w.remaining;
      const unit = isRelic ? '遗物' : '碎片';
      return `<div class="shop-ex-row">
        <div class="shop-ex-info"><b>${unit}</b>
          <span class="hint">本周 ${num(w.sold)}/${num(w.limit)} · 剩余 ${num(w.remaining)}</span></div>
        <div class="shop-ex-next">当前单价 <b>${w.unitPrice == null ? '已兑完' : cn(w.unitPrice) + ' 金'}</b></div>
        <div class="shop-ex-buy">
          <select class="qty-sel" data-act="shopqty" data-id="${w.target}" aria-label="兑换数量">
            ${[1, 10, 100].map((n) => `<option value="${n}" ${n === qty ? 'selected' : ''}>${n}</option>`).join('')}
          </select>
          <button class="btn sm primary" data-act="weeklyex" data-id="${w.target}" ${afford ? '' : 'disabled'}>兑换 ${qty} · ${cn(cost)} 金</button>
        </div>
      </div>`;
    }).join('');

    const f = p.fragmentExchange;
    const fq = view.shopQty.frag;
    const fAfford = b.fragments >= fq && fq <= f.remaining;
    return `<div class="panel">
        <div class="panel-head"><h2>遗物商店</h2><span class="hint">原版增益与兑换 · 每周一重置</span></div>
        <div class="shop-balances">
          <span>金币 <b class="gold">${cn(b.gold)}</b></span>
          <span>遗物 <b class="relic">${cn(b.relics)}</b></span>
          <span>碎片 <b>${cn(b.fragments)}</b></span>
        </div>
        <div class="buff-active"><span class="k">生效中</span><div>${active}</div></div>
      </div>
      <div class="panel">
        <div class="panel-head"><h2>宝箱柜</h2><span class="hint">原版实物宝箱 · 按权重开出装备 · 奥术 1500 次保底</span></div>
        <div class="chest-list">${chestCards}</div>
      </div>
      <div class="panel">
        <div class="panel-head"><h2>临时增益</h2><span class="hint">购买后立即生效，可续期</span></div>
        <div class="shop-grid">${buffCards}</div>
      </div>
      <div class="panel">
        <div class="panel-head"><h2>周兑换</h2><span class="hint">价格随本周兑换量上涨</span></div>
        <div class="shop-ex-list">${weeklyRows}</div>
      </div>
      <div class="panel">
        <div class="panel-head"><h2>碎片兑换</h2><span class="hint">1 碎片 = ${f.relicsPerFragment} 遗物</span></div>
        <div class="shop-ex-row">
          <div class="shop-ex-info"><b>碎片 → 遗物</b>
            <span class="hint">本周 ${num(f.spent)}/${num(f.limit)} · 剩余 ${num(f.remaining)}</span></div>
          <div class="shop-ex-next">比例 <b>1 : ${f.relicsPerFragment}</b></div>
          <div class="shop-ex-buy">
            <select class="qty-sel" data-act="shopqty" data-id="frag" aria-label="兑换数量">
              ${[1, 10, 100].map((n) => `<option value="${n}" ${n === fq ? 'selected' : ''}>${n}</option>`).join('')}
            </select>
            <button class="btn sm primary" data-act="fragex" ${fAfford ? '' : 'disabled'}>兑换 ${fq} → ${fq * f.relicsPerFragment} 遗物</button>
          </div>
        </div>
      </div>`;
  }

  // ---------- 更多 ----------
  function isYesterday(last, today) {
    const a = new Date(last + 'T00:00:00+08:00').getTime();
    const bb = new Date(today + 'T00:00:00+08:00').getTime();
    return Math.round((bb - a) / 86400000) === 1;
  }
  function renderMore() {
    const s = A.state;
    const t = A.today();
    const checked = s.checkin.last === t;
    const nextCycle = checked
      ? (s.checkin.cycle % 7) + 1
      : s.checkin.last && isYesterday(s.checkin.last, t) ? (s.checkin.cycle % 7) + 1 : 1;
    const days = A.CHECKIN_REWARDS.map((c) => {
      const done = checked && c.day <= s.checkin.cycle;
      const today = checked && c.day === s.checkin.cycle;
      const parts = [];
      if (c.gold) parts.push(cn(c.gold) + '金');
      if (c.relics) parts.push(c.relics + '遗物');
      if (c.fragments) parts.push(c.fragments + '碎片');
      if (c.chest) parts.push(`${c.chest} ×1（去商店开）`);
      return `<div class="day${done ? ' done' : ''}${today ? ' today' : ''}"><b>第${c.day}天</b>${parts.join('<br>')}</div>`;
    }).join('');
    const ov = A.statsOverview();
    const stats = [
      ['抛竿', num(s.casts)], ['鱼获', num(s.totalFish)], ['装备', num(s.totalGear)],
      ['宝箱', num(s.totalChests)], ['保底计数', `奇异 ${num(s.pity.exCur)} / 奥秘 ${num(s.pity.arCur)}`],
      ['最佳鱼获', s.history.best ? `${esc(s.history.best.name)}（${RN(s.history.best.rarity)}）` : '—'],
      ['自动卖出', `${num(ov.autoSoldCount)} 条 · ${cn(ov.autoSoldGold)} 金`],
      ['传奇鱼获', `${num(ov.legendCount)} 条`],
      ['集齐图鉴', `${num(ov.collectionsDone)} 张图`],
      ['每日专精', `已完成 ${num(ov.dailyQuestDone)} 次`],
    ].map(([k, v]) => `<div class="card"><span class="k">${k}</span><span class="v" style="font-size:13px">${v}</span></div>`).join('');
    return `
      <div class="panel help-panel" id="help-panel">
        <div class="panel-head"><h2>怎么玩</h2><span class="hint">新手先看这里</span></div>
        <p class="help-lead">这是一款纯文字钓鱼养成游戏：点「开始钓鱼」自动抛竿，钓到的鱼进鱼篓，卖出换金币，再用金币解锁更深的水域、更好的鱼竿与鱼饵。</p>
        <div class="help-list">
          <span class="h">钓鱼</span>
          <span class="i"><b>开始钓鱼</b>：每 6 秒自动抛一杆，一轮杆数 = max(100, 耐力×2)</span>
          <span class="i"><b>收杆结算</b>：随时结束本轮；关掉页面会按同样速度离线结算</span>
          <span class="i"><b>水边行囊</b>：钓鱼途中点「行囊」，可随时换图、换饵、换竿、换装备，本轮进度不清零</span>
          <span class="i"><b>快捷键</b>：空格开始 / 收杆，1–9 / 0 / - / = 切页（0 图鉴、- 成就），Ctrl+S 导出存档</span>
          <span class="h">养成</span>
          <span class="i"><b>地图</b>：等级 + 金币双门槛解锁，越深处单杆金币越多</span>
          <span class="i"><b>鱼竿 / 鱼饵 / 装备</b>：鱼竿按级加属性；鱼饵决定稀有度区间与能否出遗物、装备、宝箱</span>
          <span class="i"><b>属性</b>：力量提升单杆鱼获上限，智力提升经验与金币，运气提升稀有度，耐力决定一轮杆数</span>
          <span class="i"><b>图鉴</b>：收集与专精，专精每档永久提升该图金币与经验；每升一级专精给 1 点天赋点</span>
          <span class="i"><b>每日专精</b>：任务页每天指定一条目标鱼，钓够数量额外给 1 点专精点，离线结算也算</span>
          <span class="i"><b>专精追踪</b>：钓鱼页直接看当前水域、各稀有度的重点鱼与进度</span>
          <span class="i"><b>收藏奖励</b>：集齐一张图的全部鱼种，给遗物、该图永久 +3% 金币 / 经验和专属称号</span>
          <span class="i"><b>鱼形徽章</b>：每条鱼按其 id 生成独有的鱼形图案，不加载图片，断网也能看</span>
          <span class="i"><b>自动出售</b>：鱼篓页可设「普通 / 罕见自动卖，稀有及以上保留」，图鉴与专精照常累计</span>
          <span class="h">说明</span>
          <span class="i">数值移植自原版 <a href="https://github.com/" target="_blank" rel="noopener noreferrer">《奥术摸鱼大师 / Arcane Reelax》</a>；市场、赛事、公会、世界首领等多人系统依赖服务器，静态版不含。</span>
          <span class="i">本项目未接入账号、Firebase、API 或云端同步；存档保存在本机浏览器，换设备请用下方导出 / 导入。</span>
        </div>
      </div>
      <div class="panel">
        <div class="panel-head"><h2>签到</h2><span class="hint">${checked ? `今天已签，明天第 ${nextCycle} 天` : '今天还没签'}</span></div>
        <div class="days">${days}</div>
        <div class="panel-actions"><button class="btn primary" data-act="checkin" ${checked ? 'disabled' : ''}>${checked ? '今日已签到' : '签到'}</button></div>
      </div>
      ${renderStatsPanel()}
      <div class="panel">
        <div class="panel-head"><h2>设置</h2><span class="hint">只影响本机浏览器</span></div>
        <div class="bait-auto">
          <div class="ba-text">
            <span class="ba-title">提示音</span>
            <span class="ba-desc">钓到神话及以上时响一声，并把标签页标题闪一下。默认关闭。</span>
          </div>
          <button class="btn sm${soundOn() ? ' on' : ''}" data-act="sound">${soundOn() ? '已开启' : '已关闭'}</button>
        </div>
        <div class="side-title" style="margin-top:12px">自动出售</div>
        ${autoSellBar()}
        <p class="note" style="margin-top:8px">快捷键：空格开始 / 收杆 · 1–9 / 0 / - / = 切页（0 图鉴、- 成就）· Ctrl+S 导出存档 · Esc 关闭弹窗。</p>
      </div>
      <div class="panel"><div class="panel-head"><h2>累计</h2></div><div class="cards">${stats}</div></div>
      <div class="panel">
        <div class="panel-head"><h2>存档</h2><span class="hint">自动保存在本机浏览器</span></div>
        <div class="io">
          <div class="panel-actions">
            <button class="btn" data-act="export">导出并复制</button>
            <button class="btn" data-act="import">从下方文本导入</button>
            <button class="btn danger${view.confirmReset ? ' confirm' : ''}" data-act="reset">${view.confirmReset ? '确认清空？再点一次' : '重置存档'}</button>
          </div>
          <textarea id="savebox" placeholder="导出的存档串会出现在这里；也可以粘贴存档串后点「从下方文本导入」"></textarea>
        </div>
      </div>`;
  }

  // 产出统计：时均收益 / 稀有度分布 / 各水域对比（全部来自存档）
  function renderStatsPanel() {
    const o = A.statsOverview();
    // 小于 10 的数保留 1 位小数，避免「单杆金币」永远显示 0
    const money = (v) => {
      const n = Number(v) || 0;
      if (n >= 1000) return cn(Math.round(n));
      if (n >= 10) return Math.round(n).toLocaleString('en-US');
      return n.toFixed(1);
    };
    const cards = [
      ['每小时金币', money(o.goldPerHour)],
      ['每小时经验', money(o.expPerHour)],
      ['单杆金币', money(o.goldPerCast)],
      ['单杆经验', money(o.expPerCast)],
      ['有效时长', o.hours >= 1 ? o.hours.toFixed(1) + ' 小时' : Math.round(o.activeMs / 60000) + ' 分钟'],
      ['累计金币', money(o.goldTotal)],
    ].map(([k, v]) => `<div class="card"><span class="k">${k}</span><span class="v">${v}</span></div>`).join('');

    const rMax = Math.max(1, ...o.rarity.map((x) => x.qty));
    const rarityRows = o.rarity.filter((x) => x.qty > 0).map((x) => {
      const share = o.raritySum > 0 ? (x.qty / o.raritySum) * 100 : 0;
      return `<div class="dist-row">
        <span class="dist-k r-${x.rarity}">${RN(x.rarity)}</span>
        <span class="dist-bar"><i class="r-${x.rarity}" style="width:${(x.qty / rMax) * 100}%"></i></span>
        <span class="dist-v">${num(x.qty)} · ${share.toFixed(1)}%</span>
      </div>`;
    }).join('') || '<div class="empty">还没有鱼获数据，钓几杆就有了。</div>';

    const biomeMax = Math.max(1, ...o.biomes.map((x) => x.gold));
    const biomeRows = o.biomes.filter((x) => x.casts > 0).map((x) => `<div class="dist-row">
        <span class="dist-k">${esc(x.name)}</span>
        <span class="dist-bar"><i style="width:${(x.gold / biomeMax) * 100}%"></i></span>
        <span class="dist-v">${cn(x.gold)} 金 · ${num(x.casts)} 杆 · 均 ${money(x.goldPerCast)}/杆</span>
      </div>`).join('') || '<div class="empty">还没有各水域的产出记录。</div>';

    const estNote = o.estimated
      ? '<p class="note" style="margin-top:8px">旧存档没有历史产出记录，累计与时均按「当前配置的理论单杆收益 × 累计抛竿」估算；从本版本起改为逐杆实测。</p>'
      : '<p class="note" style="margin-top:8px">有效时长按累计抛竿 × 6 秒计算（含离线结算）。</p>';

    return `<div class="panel" id="stats-panel">
      <div class="panel-head"><h2>产出统计</h2><span class="hint">在线 ${num(o.onlineCasts)} 杆 · 离线 ${num(o.offlineCasts)} 杆</span></div>
      <div class="cards stats-cards">${cards}</div>
      <div class="side-title">稀有度分布</div>
      <div class="dist-list">${rarityRows}</div>
      <div class="side-title">各水域产量</div>
      <div class="dist-list">${biomeRows}</div>
      ${estNote}
    </div>`;
  }

  // ---------- 悬浮按钮 ----------
  let fabEl = null;
  function updateFab() {
    const s = A.state;
    document.body.classList.toggle('hasfab', view.tab !== 'fish');
    if (view.tab === 'fish') {
      if (fabEl) { fabEl.remove(); fabEl = null; }
      return;
    }
    if (!fabEl) {
      fabEl = document.createElement('button');
      fabEl.className = 'fab';
      fabEl.dataset.act = 'tab';
      fabEl.dataset.id = 'fish';
      document.body.appendChild(fabEl);
    }
    if (s.run) {
      const done = s.run.totalCasts - s.run.remaining;
      fabEl.innerHTML = `<span class="pulse"></span>钓鱼中 ${num(done)}/${num(s.run.totalCasts)}`;
    } else {
      fabEl.textContent = '开始钓鱼';
    }
  }

  // ---------- 交互 ----------
  function after(res) {
    if (!res) return;
    if (res.msg) toast(res.msg, res.ok !== false);
    refreshBadges();
    updateHud();
    if (view.tab !== 'fish') render();
  }

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    handleAct(el.dataset.act, el.dataset.id, el.dataset.n != null ? Number(el.dataset.n) : 0, el);
  });

  // ---------- 收杆小结卡片 ----------
  let summaryEl = null;
  function closeSummary() {
    if (summaryEl && summaryEl.parentNode) summaryEl.parentNode.removeChild(summaryEl);
    summaryEl = null;
  }
  function showSummary(sm) {
    closeSummary();
    const casts = Math.max(1, sm.casts || 0);
    // 一轮的墙钟时长：至少按 6 秒/杆算，避免离线补算把均值拉得离谱
    const elapsedMs = Math.max(casts * 6000, Math.min(Date.now() - (sm.startedAt || Date.now()), casts * 6000 + 30000));
    const perHour = (v) => Math.round((v / elapsedMs) * 3600000);
    const rows = [
      ['抛竿', `${num(casts)} / ${num(sm.totalCasts || casts)} 杆`],
      ['金币', `+${num(sm.gold)}（均 ${num(Math.round(sm.gold / casts))}/杆）`],
      ['经验', `+${num(sm.exp)}（均 ${num(Math.round(sm.exp / casts))}/杆）`],
      ['鱼获', `${num(sm.fish)} 条`],
      ['本轮时长', dur(elapsedMs)],
      ['折合时均', `${cn(perHour(sm.gold))} 金 / 时 · ${cn(perHour(sm.exp))} 经验 / 时`],
    ].map(([k, v]) => `<div class="sum-row"><span class="k">${k}</span><span class="v">${v}</span></div>`).join('');

    const el = document.createElement('div');
    el.className = 'modal summary-modal';
    el.innerHTML = `<div class="modal-card summary-card" role="dialog" aria-modal="true" aria-labelledby="sum-title">
      <div class="modal-head"><h2 id="sum-title">本轮小结</h2><button class="iconbtn" data-sum="close" aria-label="关闭">×</button></div>
      <div class="sum-rows">${rows}</div>
      <div class="modal-actions">
        <button class="btn" data-sum="stats">查看产出统计</button>
        <button class="btn primary" data-sum="close">好</button>
      </div>
    </div>`;
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-sum]');
      if (!b) {
        if (e.target === el) closeSummary();
        return;
      }
      const act = b.dataset.sum;
      closeSummary();
      if (act === 'stats') setTab('more');
    });
    document.body.appendChild(el);
    summaryEl = el;
  }

  // 离线结算卡片：重新打开页面时总结离开这段时间钓了多少、赚了多少、最好的是什么
  function showOfflineCard(o) {
    closeSummary();
    const rows = [
      ['结算时长', dur(o.ms)],
      ['补算抛竿', `${num(o.casts)} 杆`],
      ['金币', `+${num(o.gold)}`],
      ['经验', `+${num(o.exp)}`],
      ['鱼获', `${num(o.fish)} 条`],
      ['最高稀有度', o.best ? `${RN(o.best.rarity)} · ${o.best.name}` : '—'],
    ].map(([k, v]) => `<div class="sum-row"><span class="k">${k}</span><span class="v">${v}</span></div>`).join('');
    const el = document.createElement('div');
    el.className = 'modal summary-modal';
    el.innerHTML = `<div class="modal-card summary-card offline-card" role="dialog" aria-modal="true" aria-labelledby="off-title">
      <div class="modal-head"><h2 id="off-title">离线结算</h2><button class="iconbtn" data-off="close" aria-label="关闭">×</button></div>
      <p class="off-lead">你不在的时候，水边一直按 6 秒一杆在结算。</p>
      <div class="sum-rows">${rows}</div>
      <div class="modal-actions">
        <button class="btn" data-off="log">看钓获记录</button>
        <button class="btn primary" data-off="close">好</button>
      </div>
    </div>`;
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-off]');
      if (!b) { if (e.target === el) closeSummary(); return; }
      const act = b.dataset.off;
      closeSummary();
      if (act === 'log') setTab('fish');
    });
    document.body.appendChild(el);
    summaryEl = el;
  }
  // 统一的动作分发：点击委托与键盘快捷键共用
  function handleAct(act, id, n, el) {
    const s = A.state;

    switch (act) {
      case 'tab': setTab(id, el.dataset.help === '1'); return;
      case 'menu': toggleDrawer(); return;
      case 'collapse': toggleNav(); return;
      case 'rename': openRename(); return;
      case 'pack': openPack(); return;
      case 'packclose': closePack(); return;
      case 'packgo': {
        const r = A.gotoBiome(id);
        toast(r.msg, r.ok);
        if (r.ok) { renderPack(); updateHud(); updateFishBar(); }
        return;
      }
      case 'packbait': {
        const r = A.selectBait(id);
        toast(r.msg, r.ok);
        if (r.ok) { renderPack(); updateHud(); updateFishBar(); }
        return;
      }
      case 'packrod': {
        const r = A.equipRod(id);
        toast(r.msg, r.ok);
        if (r.ok) { renderPack(); updateHud(); updateFishBar(); }
        return;
      }
      case 'packgear': {
        const r = A.equipGear(id);
        toast(r.msg, r.ok);
        if (r.ok) { renderPack(); updateHud(); updateFishBar(); }
        return;
      }
      case 'renameclose': closeRename(); return;
      case 'renamesave': saveRename(); return;

      case 'toggleRun': {
        if (s.run) {
          const r = A.stopRun('manual');
          if (r.ok) {
            pushFeed({ type: 'sys', text: `收杆：本轮 ${num(r.summary.casts)} 杆 · +${num(r.summary.gold)} 金 · +${num(r.summary.exp)} 经验 · 鱼 ${num(r.summary.fish)} 条`, cls: 'good' });
            // 有实际产出才弹小结卡，空轮不打扰
            if (r.summary.casts > 0) showSummary(r.summary);
          }
        } else {
          const r = A.startRun();
          if (r.ok) pushFeed({ type: 'sys', text: `甩出第一杆，本轮 ${num(r.totalCasts)} 杆`, cls: 'good' });
          else toast(r.msg, false);
        }
        updateHud();
        updateTitle();
        updateFishBar();
        return;
      }

      case 'go': after(A.gotoBiome(id)); return;
      case 'unlock': after(A.unlockBiome(id)); return;

      case 'sell': after(A.sellFish(id, n || null)); return;
      case 'sellAll': after(A.sellFish('all')); return;

      // ---- V3.2.6 鱼篓：排序 / 搜索 / 多选 / 批量卖 ----
      case 'bagsort': view.bagSort = id; view.bagLimit = 60; render(); return;
      case 'bagmore': view.bagLimit += 60; render(); return;
      case 'bagmulti': view.bagMulti = !view.bagMulti; if (!view.bagMulti) view.bagSel.clear(); render(); return;
      case 'bagpick': {
        const fid = id;
        if (view.bagSel.has(fid)) view.bagSel.delete(fid); else view.bagSel.add(fid);
        render();
        return;
      }
      case 'bagselall': {
        for (const it of bagList().slice(0, view.bagLimit)) view.bagSel.add(it.def.id);
        render();
        return;
      }
      case 'bagselnone': view.bagSel.clear(); render(); return;
      case 'bagsell': {
        const ids = [...view.bagSel];
        const r = A.sellFishMany(ids);
        toast(r.msg, r.ok);
        if (r.ok) {
          view.bagSel.clear();
          updateHud();
          render();
        }
        return;
      }

      // ---- V3.3.0 装备批量分解 ----
      case 'gearsort': view.gearSort = id; view.gearLimit = 60; view.gearSel.clear(); render(); return;
      case 'gearmore': view.gearLimit += 60; render(); return;
      case 'gearmulti': view.gearMulti = !view.gearMulti; if (!view.gearMulti) view.gearSel.clear(); render(); return;
      case 'gearpick': {
        if (Object.values(A.state.equipped).includes(id)) return;
        if (view.gearSel.has(id)) view.gearSel.delete(id); else view.gearSel.add(id);
        render();
        return;
      }
      case 'gearselall': {
        const worn = new Set(Object.values(A.state.equipped).filter(Boolean));
        for (const g of gearList().slice(0, view.gearLimit)) if (!worn.has(g.id)) view.gearSel.add(g.id);
        render();
        return;
      }
      case 'gearselnone': view.gearSel.clear(); render(); return;
      case 'gearsell': {
        const r = A.sellGearMany([...view.gearSel]);
        toast(r.msg, r.ok);
        if (r.ok) {
          view.gearSel.clear();
          updateHud();
          render();
        }
        return;
      }

      // ---- V3.2.6 图鉴：稀有度筛选 / 搜索 / 加载更多 ----
      case 'codexrarity': view.codexRarity = id; view.codexLimit = 60; render(); return;
      case 'codexmore': view.codexLimit += 60; render(); return;

      // ---- V3.2.8 图鉴追猎 ----
      case 'hunt': {
        const r = A.huntFish(id);
        if (!r.ok) {
          toast(r.msg, false);
          if (r.needUnlock) { view.codexBiome = r.biomeId; render(); }
          return;
        }
        view.huntFishId = id;
        view.codexBiome = r.fish.biomeId;
        view.codexRarity = 'all';
        view.codexQuery = '';
        render();
        const reachable = r.plan.best.chance > 0;
        toast(reachable ? `${r.msg} 每杆约 ${chanceLabel(r.plan.current.chance)}` : r.msg, reachable);
        return;
      }
      case 'huntclear': view.huntFishId = null; render(); return;

      // ---- V3.2.7 自动出售 / 传奇鱼获 ----
      case 'autosell': {
        const r = A.setAutoSell(n || 0);
        toast(r.msg, r.ok);
        updateHud();
        render();
        return;
      }
      case 'legendclear': {
        if (!view.confirmLegend) {
          view.confirmLegend = true;
          render();
          toast('再点一次会清空全部传奇鱼获记录', false);
          setTimeout(() => {
            if (view.confirmLegend) { view.confirmLegend = false; if (view.tab === 'ach') render(); }
          }, 4000);
          return;
        }
        view.confirmLegend = false;
        const r = A.clearLegend();
        toast(r.msg, r.ok);
        render();
        return;
      }

      case 'buyrod': after(A.buyRod(id)); return;
      case 'equiprod': after(A.equipRod(id)); return;
      case 'uprod': after(A.upgradeRod(n || 1)); return;

      case 'buybait': after(A.buyBait(id, n || 10)); return;
      case 'usebait': after(A.selectBait(id)); return;
      case 'autobait': {
        const bag = s.baits[id];
        const on = !(bag && bag.auto);
        const r = A.setAutoRefill(id, on, 100);
        if (r.ok) toast(`${A.baitById.get(id).name} 自动补货已${on ? '开启' : '关闭'}（每次 100）`, true);
        else toast(r.msg, false);
        updateHud();
        render();
        return;
      }

      case 'baitauto': {
        const on = n === 1;
        const r = A.setBaitAuto(on, 100);
        toast(r.msg, r.ok);
        updateHud();
        render();
        return;
      }

      case 'equipgear': after(A.equipGear(id)); return;
      case 'upgear': after(A.upgradeGear(id)); return;
      case 'sellgear': after(A.sellGear(id)); return;

      case 'alloc': after(A.allocate(id, n || 1)); return;
      case 'buypoint': after(A.buyStatPoint(id, n || 1)); return;
      case 'resetstats': after(A.resetStats()); return;

      case 'codexBiome': view.codexBiome = id; render(); return;

      case 'qperiod': view.questPeriod = id; render(); return;
      case 'qreroll': after(A.rerollQuests(id)); return;

      case 'achcat': view.achCat = id; render(); return;
      case 'achfilter': view.achOnlyClaimable = !view.achOnlyClaimable; render(); return;
      case 'achclaim': after(A.claimAchievement(id)); return;
      case 'achall': after(A.claimAllAchievements()); return;
      case 'title': after(A.equipTitle(id || null)); return;

      case 'talent': after(A.upgradeTalent(id)); return;
      case 'talentreset': after(A.resetTalents()); return;

      case 'buybuff': after(A.buyShopBuff(id)); return;
      case 'weeklyex': after(A.weeklyExchange(id, view.shopQty[id] || 1)); return;
      case 'fragex': after(A.fragmentToRelic(view.shopQty.frag || 1)); return;

      case 'buychest': {
        const cur = view.chestCur[id] || 'gold';
        const r = A.buyChest(id, cur, view.chestQty);
        toast(r.msg, r.ok);
        if (r.ok) { refreshBadges(); updateHud(); render(); }
        return;
      }
      case 'openchest': {
        const r = A.openChest(id, Math.min(view.chestQty, A.state.chestBag[id] || 0));
        if (!r.ok) { toast(r.msg, false); return; }
        toast(r.msg, true);
        for (const g of r.gears) {
          pushFeed({
            type: 'catch',
            r: { kind: 'gear', rarity: g.rarity, gear: g, gold: 0, exp: 0, at: Date.now(), chestOpen: true },
          });
        }
        if (r.best && A.RARITY_ORDER.indexOf(r.best.rarity) >= 6) {
          flashTitle(r.best.name, A.RARITY_NAME[r.best.rarity]);
          playChime(A.RARITY_ORDER.indexOf(r.best.rarity) >= 7 ? 'mythic' : 'rare');
        }
        refreshBadges();
        updateHud();
        updateSideStats();
        render();
        return;
      }

      case 'theme': toggleTheme(); return;
      case 'sound': {
        const on = !soundOn();
        setSound(on);
        applySoundBtn();
        if (view.tab === 'more') render();
        toast(on ? '提示音已开启，钓到稀有鱼会响' : '提示音已关闭', true);
        if (on) playChime('rare');
        return;
      }
      case 'quickexport': {
        const str = A.exportSave();
        const box = $('savebox');
        if (box) box.value = str;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(str).then(
            () => toast('存档已复制到剪贴板（Ctrl+S 也可以）', true),
            () => toast('已生成存档串，请到「更多 → 存档」手动复制', true),
          );
        } else {
          toast('已生成存档串，请到「更多 → 存档」手动复制', true);
        }
        return;
      }
      case 'checkin': {
        const r = A.checkin();
        if (r.ok && r.reward.chest) {
          pushFeed({ type: 'sys', text: `${r.reward.chest} ×1 已放进宝箱柜，去「遗物商店 → 宝箱柜」开启`, cls: 'good' });
        }
        after(r);
        return;
      }

      case 'export': {
        const str = A.exportSave();
        const box = $('savebox');
        if (box) box.value = str;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(str).then(
            () => toast('存档已复制到剪贴板', true),
            () => toast('已生成存档串，请手动复制', true),
          );
        } else {
          toast('已生成存档串，请手动复制', true);
        }
        return;
      }
      case 'import': {
        const box = $('savebox');
        const text = box ? box.value.trim() : '';
        if (!text) { toast('先把存档串粘贴到下面的文本框', false); return; }
        const r = A.importSave(text);
        toast(r.msg, r.ok);
        if (r.ok) {
          fishDom = null; sideDom = null; latestItem = null;
          feedBuffer.length = 0;
          tabsSig = '';
          updateHud(); render();
        }
        return;
      }
      case 'reset': {
        if (!view.confirmReset) {
          view.confirmReset = true;
          render();
          toast('再点一次「确认清空」会删除全部进度', false);
          setTimeout(() => {
            if (view.confirmReset) { view.confirmReset = false; if (view.tab === 'more') render(); }
          }, 4000);
          return;
        }
        view.confirmReset = false;
        A.reset();
        feedBuffer.length = 0;
        latestItem = null;
        fishDom = null; sideDom = null; tabsSig = '';
        updateHud(); render();
        toast('已重置，从月落溪谷重新开始', true);
        return;
      }
    }
  }

  document.addEventListener('change', (e) => {
    const chestCurSel = e.target.closest('[data-act="chestcur"]');
    if (chestCurSel) {
      view.chestCur[chestCurSel.dataset.id] = chestCurSel.value;
      render();
      return;
    }
    const chestQtySel = e.target.closest('[data-act="chestqty"]');
    if (chestQtySel) {
      view.chestQty = Math.max(1, Number(chestQtySel.value) || 1);
      render();
      return;
    }
    const el = e.target.closest('[data-act="shopqty"]');
    if (el) {
      view.shopQty[el.dataset.id] = Number(el.value) || 1;
      render();
      return;
    }
    // 多选复选框
    const pick = e.target.closest('[data-act="bagpick"]');
    if (pick) {
      const fid = pick.dataset.id;
      if (pick.checked) view.bagSel.add(fid); else view.bagSel.delete(fid);
      render();
    }
  });

  // 搜索框：输入即过滤（重绘后自动把焦点与光标放回搜索框）
  function bindSearch(inputId, apply, keepFocus) {
    let timer = null;
    document.addEventListener('input', (e) => {
      if (!e.target || e.target.id !== inputId) return;
      const val = e.target.value;
      const pos = e.target.selectionStart;
      clearTimeout(timer);
      timer = setTimeout(() => {
        apply(val);
        render();
        const box = $(inputId);
        if (box) {
          box.focus();
          if (keepFocus && pos != null) { try { box.setSelectionRange(pos, pos); } catch (err) { /* 忽略 */ } }
        }
      }, 160);
    });
  }

  // 鱼篓 / 图鉴的右键菜单
  let ctxEl = null;
  function closeCtx() {
    if (ctxEl && ctxEl.parentNode) ctxEl.parentNode.removeChild(ctxEl);
    ctxEl = null;
  }
  function openCtx(x, y, fishId) {
    closeCtx();
    const def = A.fishById.get(fishId);
    if (!def) return;
    const el = document.createElement('div');
    el.className = 'ctx-menu';
    el.innerHTML =
      `<div class="ctx-title">${esc(def.n)} <span class="r-${def.r}">${RN(def.r)}</span></div>` +
      `<button data-ctx-act="sell" data-n="1">卖 1 条</button>` +
      `<button data-ctx-act="sell" data-n="10">卖 10 条</button>` +
      `<button data-ctx-act="sell" data-n="0">全卖</button>` +
      `<button data-ctx-act="dex">在图鉴中查看</button>`;
    el.style.left = Math.min(x, window.innerWidth - 180) + 'px';
    el.style.top = Math.min(y, window.innerHeight - 190) + 'px';
    el.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-ctx-act]');
      if (!b) return;
      const act = b.dataset.ctxAct;
      closeCtx();
      if (act === 'sell') {
        after(A.sellFish(fishId, Number(b.dataset.n) || null));
      } else if (act === 'dex') {
        view.codexBiome = def.b;
        view.codexRarity = 'all';
        view.codexQuery = '';
        view.codexLimit = 600;
        setTab('codex');
      }
    });
    document.body.appendChild(el);
    ctxEl = el;
  }
  document.addEventListener('contextmenu', (e) => {
    const row = e.target.closest('[data-ctx]');
    if (!row) { closeCtx(); return; }
    e.preventDefault();
    openCtx(e.clientX, e.clientY, row.dataset.ctx);
  });
  document.addEventListener('click', (e) => {
    if (ctxEl && !e.target.closest('.ctx-menu')) closeCtx();
  });
  window.addEventListener('resize', closeCtx);
  window.addEventListener('scroll', closeCtx, true);

  // ---------- 标签页标题：跟着钓鱼状态走，稀有鱼闪一下 ----------
  const BASE_TITLE = '奥术摸鱼大师 · 文字版';
  let titleTimer = null;
  let flashTimer = null;
  function updateTitle() {
    const s = A.state;
    if (!s || !s.run) {
      if (document.title !== BASE_TITLE) document.title = BASE_TITLE;
      return;
    }
    const done = s.run.totalCasts - s.run.remaining;
    const t = `钓鱼中 ${done}/${s.run.totalCasts} · 奥术摸鱼大师`;
    if (document.title !== t) document.title = t;
  }
  // 钓到神话及以上时把标题闪 4 次，挂在后台也能一眼看到
  function flashTitle(name, rarityName) {
    clearInterval(flashTimer);
    let n = 0;
    const label = `★ ${rarityName} ${name}`;
    flashTimer = setInterval(() => {
      document.title = n % 2 === 0 ? label : BASE_TITLE;
      n += 1;
      if (n >= 6) {
        clearInterval(flashTimer);
        updateTitle();
      }
    }, 700);
  }

  // ---------- 提示音（默认关闭，WebAudio 合成，不加载音频文件） ----------
  const SOUND_KEY = 'arcane-sound';
  let audioCtx = null;
  function soundOn() {
    try { return localStorage.getItem(SOUND_KEY) === '1'; } catch (e) { return false; }
  }
  function setSound(on) {
    try { localStorage.setItem(SOUND_KEY, on ? '1' : '0'); } catch (e) { /* 忽略 */ }
  }
  function playChime(kind) {
    if (!soundOn()) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const now = audioCtx.currentTime;
      const notes = kind === 'mythic' ? [880, 1174.7, 1568] : [659.3, 987.8];
      notes.forEach((f, i) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.value = f;
        gain.gain.setValueAtTime(0, now + i * 0.12);
        gain.gain.linearRampToValueAtTime(0.18, now + i * 0.12 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.12 + 0.45);
        osc.connect(gain).connect(audioCtx.destination);
        osc.start(now + i * 0.12);
        osc.stop(now + i * 0.12 + 0.5);
      });
    } catch (e) { /* 浏览器不支持就静默 */ }
  }

  // 顶栏声音开关：图标与 aria 状态跟着走
  function applySoundBtn() {
    const btn = $('sound-btn');
    if (!btn) return;
    const on = soundOn();
    btn.innerHTML = ic(on ? 'soundOn' : 'soundOff');
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-label', on ? '关闭提示音' : '开启提示音');
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.title = on ? '提示音：开（稀有鱼会响）' : '提示音：关（点击开启）';
  }

  document.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) || '';
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable);

    if (e.key === 'Escape') {
      const modal = $('rename-modal');
      const pack = $('pack-modal');
      if (ctxEl) closeCtx();
      else if (summaryEl) closeSummary();
      else if (modal && !modal.hidden) closeRename();
      else if (pack && !pack.hidden) closePack();
      else if (view.drawerOpen) toggleDrawer(false);
      return;
    }
    if (e.key === 'Enter' && e.target && e.target.id === 'rename-input') { saveRename(); return; }

    // Ctrl/Cmd + S：直接导出存档
    if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
      e.preventDefault();
      const str = A.exportSave();
      const box = $('savebox');
      if (box) box.value = str;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(str).then(
          () => toast('存档已复制到剪贴板', true),
          () => toast('已生成存档串，请到「更多 → 存档」手动复制', true),
        );
      } else {
        toast('已生成存档串，请到「更多 → 存档」手动复制', true);
      }
      return;
    }

    if (typing) return;

    // 弹窗打开时不吃快捷键，避免误触
    const anyModal = summaryEl || ctxEl ||
      ($('rename-modal') && !$('rename-modal').hidden) ||
      ($('pack-modal') && !$('pack-modal').hidden);
    if (anyModal) return;

    // 空格：开始 / 收杆
    if (e.code === 'Space' || e.key === ' ') {
      e.preventDefault();
      handleAct('toggleRun');
      return;
    }
    // 1–9 / 0 / - / =：12 个页签都可直接切（按侧栏顺序）
    const tabKeys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '='];
    const idx = tabKeys.indexOf(e.key);
    if (idx >= 0) {
      const flat = NAV.flatMap((g) => g.items);
      const target = flat[idx];
      if (target) { e.preventDefault(); setTab(target.id); }
    }
  });

  $('rename-modal').addEventListener('click', (e) => {
    if (e.target.id === 'rename-modal') closeRename();
  });
  $('pack-modal').addEventListener('click', (e) => {
    if (e.target.id === 'pack-modal') closePack();
  });

  // ---------- 主循环 ----------
  function loop() {
    const s = A.state;
    if (s.run && Date.now() >= s.run.nextCastAt) {
      const total = s.run.totalCasts;
      const res = A.settle(Date.now());
      if (res.results.length) pushResults(res.results);
      if (res.quest && res.quest.gotRelics > 0) {
        pushFeed({ type: 'sys', text: `任务完成 · 遗物 +${num(res.quest.gotRelics)}`, cls: 'good' });
        refreshBadges();
      }
      if (res.ended) pushFeed({ type: 'sys', text: `这一轮 ${num(total)} 杆钓完了，点「开始钓鱼」继续`, cls: 'good' });
      if (view.tab === 'fish') updateFishBar();
      if (view.tab === 'quest') render();
    }
    updateHud();
    updateTitle();
    if (view.tab === 'fish') updateFishBar();
  }

  // ---------- 启动 ----------
  function boot() {
    applyTheme(currentTheme());
    applyDrawer();
    const had = A.load();
    A.masteryNode(A.state.biome);
    A.ensureQuests(Date.now());
    A.ensureDailyQuest(Date.now());
    // 重载后没有本次会话的鱼获记录时，用最近一条传奇留档填充「最新鱼获」，避免空卡
    if (!latestItem && A.state.legend && A.state.legend.length) {
      const l = A.state.legend[0];
      const def = A.fishById.get(l.id);
      if (def) {
        latestItem = {
          kind: 'fish', rarity: l.rarity, fish: def, biomeId: l.biomeId,
          quantity: l.qty, gold: null, exp: null, legacy: true,
        };
      }
    }
    refreshBadges();
    document.body.dataset.tab = view.tab;

    if (!had) {
      pushFeed({ type: 'sys', text: '你在月落溪谷的浅滩上醒来，手里握着一根潮木新手竿。', cls: 'good' });
      pushFeed({ type: 'sys', text: '溪水很清，鱼群在卵石间穿行。点「开始钓鱼」把第一杆甩出去。' });
    } else {
      pushFeed({ type: 'sys', text: `读取存档：Lv.${num(A.state.level)} · ${cn(A.state.gold)} 金币 · ${A.biomeById.get(A.state.biome).name}` });
      if (A.state.run) {
        const before = { ...A.state.run };
        const res = A.settle(Date.now());
        if (res.casts > 0) {
          const gold = res.results.reduce((a, r) => a + r.gold, 0);
          const exp = res.results.reduce((a, r) => a + r.exp, 0);
          const fish = res.results.reduce((a, r) => a + (r.fish ? r.quantity : 0), 0);
          pushFeed({ type: 'sys', text: `离线结算 ${num(res.casts)} 杆 · +${num(gold)} 金 · +${num(exp)} 经验 · 鱼 ${num(fish)} 条`, cls: 'good' });
          let best = null;
          for (const r of res.results) {
            pushFeed({ type: 'catch', r });
            if (r.rarity && (!best || RI(r.rarity) > RI(best.rarity))) {
              best = { rarity: r.rarity, name: r.kind === 'fish' ? r.fish.n : r.kind === 'gear' ? r.gear.name : '遗物' };
            }
            if (RI(r.rarity) >= 5) {
              const nm = r.kind === 'fish' ? r.fish.n : r.kind === 'gear' ? r.gear.name : '遗物';
              toast(`★ ${RN(r.rarity)}　${nm}`, true);
            }
          }
          // 和在线结算共用鱼饵提示：用尽切回基础饵 / 自动补货 / 金币不足
          pushBaitNotices(res.results);
          if (res.ended) pushFeed({ type: 'sys', text: `这一轮 ${num(before.totalCasts)} 杆已钓完`, cls: 'good' });
          // 离线结算卡片：杆数 / 金币 / 经验 / 鱼获 / 最高稀有度
          showOfflineCard({
            casts: res.casts,
            ms: res.casts * A.CAST_INTERVAL_MS,
            gold, exp, fish, best,
          });
          if (RI(best && best.rarity) >= 6) playChime(RI(best.rarity) >= 7 ? 'mythic' : 'rare');
        }
      }
      if (A.state.checkin.last !== A.today()) {
        pushFeed({ type: 'sys', text: '今日尚未签到，去「更多」里签一下。' });
      }
    }

    renderTabs();
    renderDock();
    render();
    updateHud();
    updateTitle();
    applySoundBtn();
    bindSearch('bag-search', (v) => { view.bagQuery = v; view.bagLimit = 60; }, true);
    bindSearch('codex-search', (v) => { view.codexQuery = v; view.codexLimit = 60; }, true);
    // 倒计时显示到 0.1 秒，250ms 一刷会跳 0.2~0.3 秒；100ms 才跟得上
    setInterval(loop, 100);
    setInterval(() => A.save(), 5000);
    window.addEventListener('beforeunload', () => A.save());
  }

  boot();
})();
