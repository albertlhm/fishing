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

  // ---------- 视图状态 ----------
  const view = {
    tab: 'fish', codexBiome: null, codexRarity: 'all', codexSearch: '', codexPage: 0,
    bagSearch: '', bagSort: 'rarity', bagSelected: new Set(), confirmReset: false,
    questPeriod: 'daily', achCat: 'all', achOnlyClaimable: false,
    shopQty: { relic: 1, fragment: 1, frag: 1 },
    drawerOpen: false,
  };
  const feedBuffer = [];       // {type:'catch',r} | {type:'sys',text,cls}
  let latestItem = null;
  let fishDom = null;
  let sideDom = null;
  let toastTimer = null;
  let titleFlashUntil = 0;
  const SOUND_KEY = 'arcane-sound-enabled';
  let soundOn = localStorage.getItem(SOUND_KEY) === '1';

  function playRareTone() {
    if (!soundOn) return;
    try { const Ctx=window.AudioContext||window.webkitAudioContext; if(!Ctx)return; const ctx=new Ctx(); [880,1174,1568].forEach((f,i)=>{const o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.value=f;g.gain.setValueAtTime(.0001,ctx.currentTime+i*.12);g.gain.exponentialRampToValueAtTime(.07,ctx.currentTime+i*.12+.025);g.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+i*.12+.24);o.connect(g);g.connect(ctx.destination);o.start(ctx.currentTime+i*.12);o.stop(ctx.currentTime+i*.12+.25);});setTimeout(()=>ctx.close(),700); } catch(e) {}
  }

  function toast(msg, ok = true) {
    toastEl.textContent = msg;
    toastEl.className = 'toast show' + (ok ? '' : ' bad');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.className = 'toast'; }, 2400);
  }

  function announceRareCatch(results) {
    if (!results.some((r) => RI(r.rarity) >= 6)) return;
    titleFlashUntil = Date.now() + 5000;
    playRareTone();
    updateHud();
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

    const runDone = s.run ? s.run.totalCasts - s.run.remaining : 0;
    const titleBase = s.run ? `钓鱼中 ${num(runDone)}/${num(s.run.totalCasts)}` : (A.state.biome ? (A.biomeById.get(s.biome) || {}).name : '待机');
    const equippedTitle = s.title ? A.TITLE_BY_ID.get(s.title) : null;
    const playerTitle = equippedTitle ? ` · ${equippedTitle.name}` : ' · 奥术摸鱼大师';
    if (Date.now() < titleFlashUntil && Math.floor(Date.now() / 350) % 2 === 0) document.title = `★ 稀有发现！${playerTitle}`;
    else document.title = `${titleBase} ${playerTitle}`;
    const soundBtn = $('sound-btn');
    if (soundBtn) { soundBtn.classList.toggle('on', soundOn); soundBtn.setAttribute('aria-pressed', String(soundOn)); soundBtn.title = soundOn ? '关闭稀有鱼提示音' : '开启稀有鱼提示音'; }
    const titleEl = $('h-title');
    if (titleEl) {
      const t = s.title ? A.TITLE_BY_ID.get(s.title) : null;
      if (t) { titleEl.textContent = t.name; titleEl.hidden = false; }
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
        return `<button class="tab${view.tab === t.id ? ' on' : ''}" data-act="tab" data-id="${t.id}" data-tooltip="${t.label}" aria-label="${t.label}" title="${t.label}">` +
          `<span class="ico">${ic(t.ico)}</span><span class="label">${t.label}</span>${extra}</button>`;
      }).join('');
      return `<div class="nav-group">${g.group}</div>${items}`;
    }).join('');
    tabsEl.innerHTML =
      `<div class="nav-head"><span>导航菜单</span><button class="collapse-btn" data-act="collapse" data-tooltip="折叠 / 展开侧栏" aria-label="折叠 / 展开侧栏" title="折叠 / 展开侧栏">${ic('panel')}</button></div>` +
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
    const pageNames = { map: '水域地图', bag: '鱼篓', gear: '装备', rod: '鱼竿', bait: '鱼饵', stats: '属性与天赋', quest: '任务', ach: '成就', codex: '图鉴', shop: '遗物商店', more: '更多' };
    screenEl.innerHTML = `<h1 class="sr-only">${pageNames[view.tab] || '钓鱼'}</h1>` + ((map[view.tab] || renderFish)());
    sideEl.innerHTML = '';
    sideDom = null;
  }

  // ---------- 钓获记录 ----------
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
        (r.forcedPity ? '<span class="note">保底</span>' : '') + '</div>';
    }
    if (r.kind === 'relic') {
      return `<div class="catch ${bc}"><span class="t ${rc}">遗物</span><span class="n">遗物</span>` +
        `<span class="q">×${num(r.relics)}</span><span class="g">+${num(r.gold)}</span>` +
        `<span class="x">+${num(r.exp)}<u>经验</u></span></div>`;
    }
    if (r.kind === 'chest') {
      return `<div class="catch ${bc}"><span class="t ${rc}">宝箱</span><span class="n">金币宝箱</span>` +
        `<span class="q">×${num(r.chests)}</span><span class="g">+${num(r.gold)}</span>` +
        `<span class="x">×${r.chestMult} 倍</span></div>`;
    }
    if (r.kind === 'gear') {
      const g = r.gear;
      const st = Object.entries(g.stats).filter(([, v]) => v > 0)
        .map(([k, v]) => `${A.STAT_NAME[k].slice(0, 1)}+${v}`).join(' ');
      return `<div class="catch ${bc}"><span class="t ${rc}">装备</span>` +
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

  function pushResults(results) {
    let ups = 0;
    const mastery = [];
    announceRareCatch(results);
    for (const r of results) {
      pushFeed({ type: 'catch', r });
      if (r.levelUps) ups += r.levelUps;
      if (r.mastery) mastery.push(r.mastery);
      if (RI(r.rarity) >= 5 && view.tab !== 'fish') {
        const nm = r.kind === 'fish' ? r.fish.n : r.kind === 'gear' ? r.gear.name : '遗物';
        toast(`★ ${RN(r.rarity)}　${nm}`, true);
      }
    }
    if (ups) pushFeed({ type: 'sys', text: `▲ 升级！Lv.${num(A.state.level)}，属性点 +${num(ups * 3)}`, cls: 'good' });
    for (const m of mastery) pushFeed({ type: 'sys', text: `专精 · ${RN(m.rarity)} 升至 Lv${m.lv}`, cls: 'good' });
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
    // 全局补饵开启但金币不够：明确告知为什么掉回基础饵
    if (fell && !refill) {
      const gAuto = A.state.baitAuto || { on: false, qty: 100 };
      const from = A.baitById.get(fell.baitFallback.from);
      if (gAuto.on && from && !from.unlimited && A.state.gold < from.price * gAuto.qty) {
        pushFeed({
          type: 'sys',
          text: `※ 金币不足 ${cn(from.price * gAuto.qty)}，无法补 ${num(gAuto.qty)} 个 ${from.name}`,
          cls: 'bad',
        });
      }
    }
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

    screenEl.innerHTML = `
      <h1 class="sr-only">钓鱼</h1>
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
            <span title="力量：影响单杆可钓数量上限">力 <b id="f-str">${num(eff.strength)}</b></span>
            <span title="智力：提升经验倍率与额外金币">智 <b id="f-int">${num(eff.intelligence)}</b></span>
            <span title="运气：提高高稀有度鱼获机会">运 <b id="f-luk">${num(eff.luck)}</b></span>
            <span title="耐力：决定每轮垂钓杆数">耐 <b id="f-end">${num(eff.endurance)}</b></span>
          </div>
        </div>
      </section>
      <details class="panel history" open>
        <summary><span>钓获记录</span><small>最近 140 条</small></summary>
        <div class="feed" id="feed" role="log" aria-live="polite" aria-relevant="additions" aria-label="钓获记录"></div>
      </details>`;

    fishDom = {
      feed: $('feed'), btn: $('runbtn'), meta: $('runmeta'), bar: $('runbar'),
      round: $('run-round'), status: $('fish-status'), wName: $('w-name'),
      wXp: $('w-xp'), wLeft: $('w-left'), wMap: $('w-map'),
      mastery: $('f-mastery'), gear: $('f-gear'), bait: $('f-bait'),
      str: $('f-str'), int: $('f-int'), luk: $('f-luk'), end: $('f-end'),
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
        ` · <span class="countdown" title="距离下一次自动抛竿的倒计时">下一杆 ${Math.max(0, (s.run.nextCastAt - Date.now()) / 1000).toFixed(1)}s</span>`;
      fishDom.bar.style.width = pct(done, s.run.totalCasts) + '%';
      // 「在线垂钓中」已由顶栏状态承担，这里只留离线说明与快捷入口，避免重复
      fishDom.status.innerHTML =
        '<span class="status-pill">关掉页面也按 6 秒/杆继续结算</span>' +
        '';
    } else {
      const total = Math.max(100, eff.endurance * 2);
      fishDom.btn.textContent = '开始钓鱼';
      fishDom.btn.classList.remove('stop');
      fishDom.btn.classList.add('primary');
      fishDom.round.textContent = '';
      fishDom.meta.innerHTML =
        `一轮 <b>${num(total)}</b> 杆 · 耐力 ${num(eff.endurance)}×2 · 每 6 秒/杆 · 离线自动结算`;
      fishDom.bar.style.width = '0%';
      fishDom.status.innerHTML =
        '<span class="status-pill">还没开始这一轮</span>' +
        '';
    }
    updateSideStats();
  }

  // ---------- 右侧信息栏 ----------
  function renderSide() {
    if (sideDom && $('latest-catch')) return;
    sideEl.innerHTML = `<section class="panel latest-card side-compact"><div class="panel-head"><h2>最新鱼获</h2><span class="hint">最近结算</span></div><div id="latest-catch">${latestHtml(latestItem)}</div></section>
      <section class="panel codex-progress-card"><div class="panel-head"><h2>图鉴进度</h2><span class="hint" id="side-codex-count">0 / ${D.fish.length}</span></div><div class="qbar"><i id="side-codex-bar"></i></div><p>已发现鱼种占全世界鱼种的比例</p><button class="btn sm" data-act="tab" data-id="codex">打开图鉴</button></section>`;
    const summary = document.createElement('section');
    summary.className = 'panel side-summary';
    summary.innerHTML = `<div class="side-title">累计统计</div><div class="stat-grid">
      <div class="stat-cell"><span class="k">抛竿</span><span class="v" id="s-casts">0</span></div><div class="stat-cell"><span class="k">鱼获</span><span class="v" id="s-fish">0</span></div>
      <div class="stat-cell"><span class="k">装备</span><span class="v" id="s-gear">0</span></div><div class="stat-cell"><span class="k">宝箱</span><span class="v" id="s-chests">0</span></div></div>
      <div class="side-title">鱼获分类</div><div class="rarity-grid" id="s-rarity"></div><div class="side-title">其他收获</div><div class="harvest-list compact">
      <div class="harvest-item relic"><span>遗物</span><b id="s-relics">0</b></div><div class="harvest-item"><span>碎片</span><b id="s-fragments">0</b></div>
      <div class="harvest-item"><span>已发现鱼种</span><b id="s-codex">0</b></div><div class="harvest-item gold"><span>金币结余</span><b id="s-gold">0</b></div></div>`;
    screenEl.appendChild(summary);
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
      gains = `<span>+${num(r.gold)} 金币</span><span class="xp">+${num(r.exp)} 经验</span>`;
    } else if (r.kind === 'relic') {
      name = '遗物';
      meta = `${RN(r.rarity)} · ×${num(r.relics)}`;
      gains = `<span>+${num(r.gold)} 金币</span><span class="xp">+${num(r.exp)} 经验</span>`;
    } else if (r.kind === 'chest') {
      name = '金币宝箱';
      meta = `${RN(r.rarity)} · ×${r.chestMult} 倍`;
      gains = `<span>+${num(r.gold)} 金币</span>`;
    } else if (r.kind === 'gear') {
      name = esc(r.gear.name);
      meta = `${A.SLOT_NAME[r.gear.slot]} · ${'★'.repeat(r.gear.stars)} · ${RN(r.rarity)}`;
      gains = `<span>+${num(r.gold)} 金币</span><span class="xp">+${num(r.exp)} 经验</span>`;
    }
    return `<div class="latest-box">
      <div class="latest-tag">${RN(r.rarity)} · ${biome ? esc(biome.name) : '钓获'}</div>
      <div class="latest-name ${rc}">${name}</div>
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
    const count = A.discoveredTotal(); const sc=$('side-codex-count'); if(sc)sc.textContent=`${num(count)} / ${num(D.fish.length)}`; const sb=$('side-codex-bar'); if(sb)sb.style.width=pct(count,D.fish.length)+'%';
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
      <div class="map-grid">${rows}</div></div>`;
  }

  // ---------- 鱼篓 ----------
  function fishList() {
    return Object.entries(A.state.fish)
      .filter(([, n]) => n > 0)
      .map(([id, n]) => ({ def: A.fishById.get(id), n }))
      .filter((x) => x.def)
      .sort((a, b) => RI(b.def.r) - RI(a.def.r) || b.def.p - a.def.p || (a.def.n < b.def.n ? -1 : 1));
  }
  function renderBag() {
    const all = fishList();
    const q = view.bagSearch.trim().toLocaleLowerCase();
    const list = all.filter((x) => !q || x.def.n.toLocaleLowerCase().includes(q) || (A.biomeById.get(x.def.b)?.name || '').includes(q));
    if (!all.length) return `<div class="panel"><div class="panel-head"><h2>鱼篓</h2></div><div class="empty">鱼篓是空的。去「钓鱼」甩一杆。</div></div>`;
    const totalQty = all.reduce((a, x) => a + x.n, 0);
    const totalGold = all.reduce((a, x) => a + A.fishStackValue(x.def.id), 0);
    const sort = view.bagSort;
    list.sort((a, b) => sort === 'price' ? b.def.p - a.def.p : sort === 'count' ? b.n - a.n : RI(b.def.r) - RI(a.def.r) || b.def.p - a.def.p || (a.def.n < b.def.n ? -1 : 1));
    const visible = list;
    const rows = visible.map((it, i) => {
      const rc = 'r-' + it.def.r;
      const stack = A.fishStackValue(it.def.id);
      const unit = it.n > 0 ? stack / it.n : it.def.p;
      const titan = unit > it.def.p + 0.5 ? '<span class="chip tchip">泰坦</span>' : '';
      const checked = view.bagSelected.has(it.def.id);
      return `<div class="bag-row${checked ? ' selected' : ''}" data-fish-id="${it.def.id}">
        <label class="bag-check"><input type="checkbox" data-act="bagselect" data-id="${it.def.id}" ${checked ? 'checked' : ''} aria-label="选择${esc(it.def.n)}"></label>
        <span class="bag-index">${String(i + 1).padStart(2, '0')}</span>
        <div class="bag-name"><b class="${rc}">${esc(it.def.n)}</b>${titan}</div>
        <span class="bag-rarity chip ${rc}">${RN(it.def.r)}</span>
        <span class="bag-unit">${cn(Math.round(unit))} 金/条</span>
        <span class="bag-qty">×${num(it.n)}</span>
        <span class="bag-total">${cn(stack)} 金</span>
        <div class="bag-actions">
          <button class="btn sm" data-act="sell" data-id="${it.def.id}" data-n="1">卖1</button>
          <button class="btn sm" data-act="sell" data-id="${it.def.id}" data-n="10">卖10</button>
          <button class="btn sm danger" data-act="sell" data-id="${it.def.id}" data-n="0">全卖</button>
        </div>
      </div>`;
    }).join('');
    const selectedCount = [...view.bagSelected].filter((id) => (A.state.fish[id] || 0) > 0).length;
    return `<div class="panel bag-panel">
      <div class="panel-head"><h2>鱼篓 · ${num(totalQty)} 条 / ${all.length} 种</h2><button class="btn sm" data-act="sellAll">全部卖出 ${cn(totalGold)} 金</button></div>
      <div class="bag-toolbar">
        <input class="search-input" type="search" placeholder="搜索鱼名或水域" value="${esc(view.bagSearch)}" data-act="bagsearch" aria-label="搜索鱼篓">
        <label class="sort-label">排序 <select data-act="bagsort" aria-label="鱼篓排序"><option value="rarity" ${sort==='rarity'?'selected':''}>稀有度</option><option value="price" ${sort==='price'?'selected':''}>单价</option><option value="count" ${sort==='count'?'selected':''}>数量</option></select></label>
        <button class="btn sm" data-act="bagselectall">${selectedCount === list.length && list.length ? '取消全选' : '全选当前'}</button>
        <button class="btn sm danger" data-act="sellselected" ${selectedCount ? '' : 'disabled'}>批量卖出 ${selectedCount} 种</button>
      </div>
      <div class="bag-table-wrap"><div class="bag-table-head"><span></span><span></span><span>鱼种</span><span>稀有度</span><span>单价</span><span>数量</span><span>合计</span><span>操作</span></div>${rows || '<div class="empty">没有匹配的鱼种。</div>'}</div>
    </div>`;
  }

  // ---------- 装备 ----------
  function gearList() {
    return A.state.gear.slice().sort((a, b) => RI(b.rarity) - RI(a.rarity) || b.quality - a.quality);
  }
  function renderGear() {
    const list = gearList();
    const equipped = A.state.equipped;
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
    const rows = list.slice(0, 60).map((g, i) => {
      const isOn = Object.values(equipped).includes(g.id);
      const rc = 'r-' + g.rarity;
      const eff = A.gearStatsAtLevel(g.stats, g.level);
      const st = Object.entries(eff).filter(([, v]) => v > 0)
        .map(([k, v]) => `${A.STAT_NAME[k].slice(0, 1)}+${v}`).join(' ');
      const upCost = g.level >= 10 ? null : A.gearUpgradeCost(g.rarity, g.level);
      return `<div class="row${isOn ? ' cur' : ''}">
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
    return `<div class="panel"><div class="panel-head"><h2>身上</h2><span class="hint">在下方列表里点击穿戴</span></div>
        <div class="cards">${slotHtml}</div></div>
      <div class="panel"><div class="panel-head"><h2>装备 · ${list.length} 件</h2><span class="hint">分解返还金币</span></div>
        <div class="rows">${rows}</div></div>`;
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
    return `<div class="panel">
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
    return `<div class="panel">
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
        <span class="nm" title="${({strength:'影响单杆鱼获数量上限',intelligence:'提升经验倍率和额外金币',luck:'增加高稀有度鱼获概率',endurance:'决定每轮钓鱼杆数'})[k]}">${A.STAT_NAME[k]}</span>
        <span class="bd">${bd}</span>
        <span class="tot">${num(st.total[k])}</span>
        <button class="btn sm" data-act="alloc" data-id="${k}" data-n="1" ${s.unspent > 0 ? '' : 'disabled'}>+1点</button>
        <button class="btn sm" data-act="alloc" data-id="${k}" data-n="10" ${s.unspent > 0 ? '' : 'disabled'}>+10点</button>
        <button class="btn sm" data-act="buypoint" data-id="${k}" data-n="1" ${s.gold >= 10000 ? '' : 'disabled'}>买1</button>
      </div>`;
    }).join('');
    const trackedHours = Math.max(1/60, (Date.now() - (s.createdAt || Date.now())) / 3600000);
    const incomePanel = renderProgressStats(trackedHours);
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
    ${incomePanel}
    ${renderTalents()}`;
  }
  function renderProgressStats(hours) {
    const s=A.state, t=s.tally || {};
    const expTotal=(t.expEarned||0);
    const goldTotal=(t.goldEarned||0);
    const rarity=Object.fromEntries(A.RARITY_ORDER.map(r=>[r,0]));
    const biomes=Object.fromEntries(D.biomes.map(b=>[b.id,{name:b.name,fish:0,casts:(t.biomeCasts||{})[b.id]||0}]));
    for(const [id,n] of Object.entries(s.codex||{})){const f=A.fishById.get(id);if(!f||!n)continue;rarity[f.r]=(rarity[f.r]||0)+n;if(biomes[f.b])biomes[f.b].fish+=n;}
    const totalFish=Object.values(rarity).reduce((a,b)=>a+b,0)||1;
    const rarityHtml=A.RARITY_ORDER.filter(r=>rarity[r]>0).map(r=>`<div class="stat-rarity"><span class="r-${r}">${RN(r)}</span><div class="qbar"><i class="r-fill-${r}" style="width:${pct(rarity[r],totalFish)}%"></i></div><b>${num(rarity[r])}</b></div>`).join('')||'<div class="empty">还没有鱼获记录。</div>';
    const biomeList=Object.values(biomes).filter(b=>b.casts||b.fish).sort((a,b)=>b.casts-a.casts||b.fish-a.fish);
    const maxC=Math.max(1,...biomeList.map(b=>b.casts));
    const biomeHtml=biomeList.map(b=>`<div class="biome-stat"><span>${esc(b.name)}</span><div class="qbar"><i style="width:${pct(b.casts,maxC)}%"></i></div><b>${num(b.casts)} 杆</b><small>${num(b.fish)} 条已收录鱼获</small></div>`).join('')||'<div class="empty">尚无水域垂钓记录。</div>';
    return `<div class="panel stats-panel"><div class="panel-head"><h2>垂钓统计</h2><span class="hint">按本机存档统计</span></div>
      <div class="cards"><div class="card"><span class="k">金币收入 / 小时</span><span class="v">${cn(Math.round(goldTotal/hours))}</span></div><div class="card"><span class="k">经验收入 / 小时</span><span class="v">${cn(Math.round(expTotal/hours))}</span></div><div class="card"><span class="k">金币累计</span><span class="v">${cn(goldTotal)}</span></div><div class="card"><span class="k">经验累计</span><span class="v">${cn(expTotal)}</span></div></div>
      <div class="stats-columns"><section><h3>鱼获稀有度分布</h3><div class="rarity-stats">${rarityHtml}</div><p class="note">分布使用图鉴中的历史鱼获数量。</p></section><section><h3>各水域产量对比</h3><div class="biome-stats">${biomeHtml}</div><p class="note">杆数为各水域累计抛竿；鱼数为图鉴已记录总量。</p></section></div>
      <p class="note">金币/经验速率按当前版本开始记录的累计结算值 ÷ 存档时长计算；旧存档不含过去的收入明细。</p></div>`;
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
  function renderCodex() {
    const s = A.state;
    const unlocked = D.biomes.filter((b) => s.unlocked[b.id]);
    const allBiomes = view.codexBiome === 'all';
    const bid = !allBiomes && view.codexBiome && s.unlocked[view.codexBiome] ? view.codexBiome : s.biome;
    const b = allBiomes ? { name: '全部水域' } : A.biomeById.get(bid);
    const pool = allBiomes ? D.fish : (A.fishByBiome.get(bid) || []);
    const masteryBiome = allBiomes ? s.biome : bid;
    const node = A.masteryNode(masteryBiome);
    const bonus = A.masteryBonus(masteryBiome);
    const chips = `<button class="btn sm${allBiomes ? ' on' : ''}" data-act="codexBiome" data-id="all">全部水域</button>` + unlocked.map((x) => `<button class="btn sm${!allBiomes && x.id === bid ? ' on' : ''}" data-act="codexBiome" data-id="${x.id}">${esc(x.name)}</button>`).join('');
    const byR = {};
    for (const f of pool) { byR[f.r] = byR[f.r] || { total: 0, got: 0 }; byR[f.r].total += 1; if ((s.codex[f.id] || 0) > 0) byR[f.r].got += 1; }
    const gotAll = Object.values(byR).reduce((a, x) => a + x.got, 0);
    const rarityChips = [{ id: 'all', label: '全部' }, ...A.RARITY_ORDER.filter((r) => byR[r]).map((r) => ({ id: r, label: RN(r) }))].map((r) => {
      const d = r.id === 'all' ? { got: gotAll, total: pool.length } : byR[r.id];
      return `<button class="chipbtn${view.codexRarity === r.id ? ' on' : ''}" data-act="codexrarity" data-id="${r.id}">${r.label}<em>${d.got}/${d.total}</em></button>`;
    }).join('');
    const mrows = A.MASTERY_RARITIES.map((r) => {
      const e = node[r], need = A.masteryRequired(r, e.lv), tgt = A.masteryTargetFish(bid, r, e.lv);
      return `<div class="mrow"><div class="top"><span class="r-${r}">${RN(r)}</span><span class="state">Lv${e.lv}</span><span class="num">${num(e.prog)}/${num(need)}</span><span class="tgt">${tgt ? '目标：' + esc(tgt.n) : '—'}</span></div><div class="mbar"><i style="width:${pct(e.prog, need)}%"></i></div></div>`;
    }).join('');
    let fish = pool.filter((f) => view.codexRarity === 'all' || f.r === view.codexRarity);
    const search = view.codexSearch.trim().toLocaleLowerCase();
    if (search) fish = fish.filter((f) => (s.codex[f.id] || 0) > 0 && (f.n.toLocaleLowerCase().includes(search) || f.d.toLocaleLowerCase().includes(search)));
    const pageSize = 120, totalPages = Math.max(1, Math.ceil(fish.length / pageSize));
    view.codexPage = Math.min(view.codexPage, totalPages - 1);
    const pageFish = fish.slice(view.codexPage * pageSize, (view.codexPage + 1) * pageSize);
    const fishCards = pageFish.map((f) => {
      const discovered = (s.codex[f.id] || 0) > 0;
      return `<article class="codex-fish${discovered ? ' discovered' : ' undiscovered'} r-border-${f.r}" aria-label="${discovered ? esc(f.n) : '未发现的' + RN(f.r) + '鱼'}">
        <div class="codex-fish-head"><span class="fish-silhouette" aria-hidden="true">${discovered ? '◉' : '???'}</span><span class="chip r-${f.r}">${RN(f.r)}</span></div>
        <h3>${discovered ? esc(f.n) : '???'}</h3>
        <p>${discovered ? esc(f.d) : '尚未发现这种鱼。抛竿探索，揭开它的名字与习性。'}</p>
        <small>${discovered ? `已发现 ×${num(s.codex[f.id])} · ${cn(f.p)} 金/条` : '未知鱼种 · 轮廓被迷雾遮蔽'}</small>
      </article>`;
    }).join('');
    return `<div class="panel codex-panel"><div class="panel-head"><h2>图鉴 · ${esc(b.name)} ${gotAll}/${pool.length}</h2><span class="hint">已收录鱼类名称与描述 · ${pool.length} 种</span></div>
      <div class="codex-biomes">${chips}</div><div class="codex-rarities">${rarityChips}</div>
      <div class="codex-tools"><input class="search-input" type="search" placeholder="搜索已发现的鱼名或描述" value="${esc(view.codexSearch)}" data-act="codexsearch" aria-label="搜索图鉴"><span>${fish.length} 种 · 每页 ${pageSize} 种</span></div>
      <div class="codex-grid">${fishCards || '<div class="empty">没有符合条件的鱼种。</div>'}</div>
      <div class="codex-pages"><button class="btn sm" data-act="codexpage" data-n="-1" ${view.codexPage<=0?'disabled':''}>上一页</button><span>第 ${view.codexPage+1} / ${totalPages} 页</span><button class="btn sm" data-act="codexpage" data-n="1" ${view.codexPage>=totalPages-1?'disabled':''}>下一页</button></div>
    </div>
    <div class="panel mastery-panel"><div class="panel-head"><h2>专精 · Lv${bonus.level}</h2><span class="hint">金币 +${(bonus.goldBp / 100).toFixed(1)}% · 经验 +${(bonus.xpBp / 100).toFixed(1)}%</span></div><div class="mastery-grid">${mrows}</div><div class="note" style="margin-top:8px">每完成一档，该水域金币与经验各 +0.5%（神话/奇异/奥秘 +1%）。每升 1 级地图专精，获得 1 点专精天赋点。</div></div>`;
  }

  // ---------- 遗物商店（原版 shop.ts 数值）----------
  function renderShop() {
    const p = A.shopPublic();
    const b = p.balances;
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
      if (c.chest) parts.push(c.chest);
      return `<div class="day${done ? ' done' : ''}${today ? ' today' : ''}"><b>第${c.day}天</b>${parts.join('<br>')}</div>`;
    }).join('');
    const stats = [
      ['抛竿', num(s.casts)], ['鱼获', num(s.totalFish)], ['装备', num(s.totalGear)],
      ['宝箱', num(s.totalChests)], ['保底计数', `奇异 ${num(s.pity.exCur)} / 奥秘 ${num(s.pity.arCur)}`],
      ['最佳鱼获', s.history.best ? `${esc(s.history.best.name)}（${RN(s.history.best.rarity)}）` : '—'],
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
          <span class="h">养成</span>
          <span class="i"><b>地图</b>：等级 + 金币双门槛解锁，越深处单杆金币越多</span>
          <span class="i"><b>鱼竿 / 鱼饵 / 装备</b>：鱼竿按级加属性；鱼饵决定稀有度区间与能否出遗物、装备、宝箱</span>
          <span class="i"><b>属性</b>：力量提升单杆鱼获上限，智力提升经验与金币，运气提升稀有度，耐力决定一轮杆数</span>
          <span class="i"><b>图鉴</b>：收集与专精，专精每档永久提升该图金币与经验</span>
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
      <div class="panel"><div class="panel-head"><h2>统计</h2></div><div class="cards">${stats}</div></div>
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

  function showRunSummary(summary) {
    let el=$('run-summary'); if(!el){el=document.createElement('div');el.id='run-summary';el.className='run-summary';el.setAttribute('role','status');document.body.appendChild(el);}
    el.innerHTML=`<b>本轮钓鱼小结</b><span>${num(summary.casts)} 杆 · ${num(summary.fish)} 条鱼</span><span>+${num(summary.gold)} 金 · +${num(summary.exp)} 经验</span><button class="iconbtn" aria-label="关闭小结" data-act="summaryclose">×</button>`; el.classList.add('show'); clearTimeout(el._timer); el._timer=setTimeout(()=>el.classList.remove('show'),8000);
  }

  function downloadSave() {
    const str = A.exportSave();
    const blob = new Blob([str], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `arcane-save-${new Date().toISOString().slice(0,10)}.txt`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    const box = $('savebox'); if (box) box.value = str;
    toast('存档已导出为文本文件', true);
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
    const act = el.dataset.act;
    const id = el.dataset.id;
    const n = el.dataset.n != null ? Number(el.dataset.n) : 0;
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
            showRunSummary(r.summary);
          }
        } else {
          const r = A.startRun();
          if (r.ok) pushFeed({ type: 'sys', text: `甩出第一杆，本轮 ${num(r.totalCasts)} 杆`, cls: 'good' });
          else toast(r.msg, false);
        }
        updateHud();
        updateFishBar();
        return;
      }

      case 'go': after(A.gotoBiome(id)); return;
      case 'unlock': after(A.unlockBiome(id)); return;

      case 'sell': after(A.sellFish(id, n || null)); return;
      case 'sellAll': after(A.sellFish('all')); return;

      case 'buyrod': after(A.buyRod(id)); return;
      case 'equiprod': after(A.equipRod(id)); return;
      case 'uprod': after(A.upgradeRod(n || 1)); return;

      case 'buybait': after(A.buyBait(id, n || 10)); return;
      case 'usebait': after(A.selectBait(id)); return;
      case 'autobait': {
        const bag = s.baits[id];
        const on = !(bag && bag.auto);
        const r = A.setAutoRefill(on, 100);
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

      case 'codexBiome': view.codexBiome = id; view.codexPage = 0; if(view.tab!=='codex')setTab('codex'); else render(); {const m=$('fish-context');if(m)m.classList.remove('show');} return;
      case 'codexFish': { const fish=A.fishById.get(id); if(fish){view.codexBiome=fish.b;view.codexRarity='all';view.codexSearch=fish.n;view.codexPage=0;setTab('codex');} {const m=$('fish-context');if(m)m.classList.remove('show');} return; }
      case 'codexrarity': view.codexRarity = id; view.codexPage = 0; render(); return;
      case 'codexpage': view.codexPage = Math.max(0, view.codexPage + n); render(); return;
      case 'bagselect': if (el.checked) view.bagSelected.add(id); else view.bagSelected.delete(id); el.closest('.bag-row')?.classList.toggle('selected', el.checked); { const b=$('[data-act="sellselected"]'); if(b){const count=[...view.bagSelected].filter(x=>(A.state.fish[x]||0)>0).length;b.disabled=!count;b.textContent=`批量卖出 ${count} 种`;} } return;
      case 'bagselectall': { const q=view.bagSearch.toLocaleLowerCase(); const ids=fishList().filter(x=>!q||x.def.n.toLocaleLowerCase().includes(q)||(A.biomeById.get(x.def.b)?.name||'').includes(view.bagSearch)).map(x=>x.def.id); const all=ids.length>0&&ids.every(x=>view.bagSelected.has(x)); ids.forEach(x=>all?view.bagSelected.delete(x):view.bagSelected.add(x)); render(); return; }
      case 'sellselected': { const ids=[...view.bagSelected]; const r=A.sellFishBatch(ids); if(r.ok)view.bagSelected.clear(); after(r); return; }
      case 'summaryclose': { const box=$('run-summary'); if(box)box.classList.remove('show'); return; }
      case 'sound': soundOn=!soundOn; localStorage.setItem(SOUND_KEY,soundOn?'1':'0'); updateHud(); toast(soundOn?'稀有鱼提示音已开启':'提示音已关闭'); return;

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

      case 'theme': toggleTheme(); return;
      case 'checkin': after(A.checkin()); return;

      case 'exportquick': downloadSave(); return;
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
  });

  document.addEventListener('input', (e) => {
    const el = e.target.closest('[data-act="bagsearch"], [data-act="codexsearch"]');
    if (!el) return;
    if (el.dataset.act === 'bagsearch') view.bagSearch = el.value;
    else { view.codexSearch = el.value; view.codexPage = 0; }
    const at = el.selectionStart; render(); const next=document.querySelector(`[data-act="${el.dataset.act}"]`); if(next){next.focus();next.setSelectionRange(at,at);}
  });
  document.addEventListener('contextmenu', (e) => {
    const row=e.target.closest('.bag-row'); if(!row)return; e.preventDefault(); const id=row.dataset.fishId; const fish=A.fishById.get(id); if(!fish)return;
    let menu=$('fish-context'); if(!menu){menu=document.createElement('div');menu.id='fish-context';menu.className='fish-context';document.body.appendChild(menu);}
    menu.innerHTML=`<b>${esc(fish.n)}</b><button data-act="sell" data-id="${id}" data-n="1">卖 1 条</button><button data-act="sell" data-id="${id}" data-n="10">卖 10 条</button><button data-act="sell" data-id="${id}" data-n="0">全部卖出</button><button data-act="codexFish" data-id="${fish.id}">查看图鉴</button>`; menu.style.left=Math.min(e.clientX,innerWidth-190)+'px';menu.style.top=Math.min(e.clientY,innerHeight-220)+'px';menu.classList.add('show');
  });
  document.addEventListener('click', (e) => { const m=$('fish-context'); if(m&&!e.target.closest('.fish-context'))m.classList.remove('show'); });

  document.addEventListener('change', (e) => {
    const el = e.target.closest('[data-act="shopqty"], [data-act="bagsort"]');
    if (!el) return;
    if (el.dataset.act === 'bagsort') view.bagSort = el.value;
    else view.shopQty[el.dataset.id] = Number(el.value) || 1;
    render();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const modal = $('rename-modal');
      const pack = $('pack-modal');
      if (modal && !modal.hidden) closeRename();
      else if (pack && !pack.hidden) closePack();
      else if (view.drawerOpen) toggleDrawer(false);
    }
    if (e.key === 'Enter' && e.target && e.target.id === 'rename-input') saveRename();
    const typing = e.target && (['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName) || e.target.isContentEditable);
    if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'Space') { e.preventDefault(); const btn = $('runbtn'); if (btn) btn.click(); return; }
    if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && /^[1-9]$/.test(e.key)) { const target = TABS[Number(e.key)-1]; if(target) setTab(target.id); return; }
    if (!typing && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); downloadSave(); }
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
    if (view.tab === 'fish') updateFishBar();
  }

  // ---------- 启动 ----------
  function boot() {
    applyTheme(currentTheme());
    applyDrawer();
    const had = A.load();
    A.masteryNode(A.state.biome);
    A.ensureQuests(Date.now());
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
          announceRareCatch(res.results);
          for (const r of res.results) {
            pushFeed({ type: 'catch', r });
            if (RI(r.rarity) >= 5) {
              const nm = r.kind === 'fish' ? r.fish.n : r.kind === 'gear' ? r.gear.name : '遗物';
              toast(`★ ${RN(r.rarity)}　${nm}`, true);
            }
          }
          if (res.ended) pushFeed({ type: 'sys', text: `这一轮 ${num(before.totalCasts)} 杆已钓完`, cls: 'good' });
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
    setInterval(loop, 250);
    setInterval(() => A.save(), 5000);
    window.addEventListener('beforeunload', () => A.save());
  }

  boot();
})();
