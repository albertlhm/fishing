/* V3.2 Premium Display：纯 UI 反馈层。
   不读取存档、不写存档、不调用游戏引擎，只观察已渲染的 DOM 并添加动画 class。 */
(function () {
  'use strict';

  if (!window.MutationObserver) return;

  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var HUD_IDS = ['h-gold', 'h-relics', 'h-fragments', 'h-points', 'h-exp', 'h-level'];
  var RARE = /(^|\s)b-(legendary|mythic|exotic|arcane)(\s|$)/;

  function flash(el) {
    if (!el || reduce) return;
    el.classList.remove('num-flash');
    void el.offsetWidth;
    el.classList.add('num-flash');
    if (el._fxTimer) clearTimeout(el._fxTimer);
    el._fxTimer = setTimeout(function () {
      el.classList.remove('num-flash');
      el._fxTimer = null;
    }, 700);
  }

  function watchHud() {
    HUD_IDS.forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      var last = el.textContent;
      new MutationObserver(function () {
        var now = el.textContent;
        if (now === last) return;
        last = now;
        flash(el);
      }).observe(el, { childList: true, characterData: true, subtree: true });
    });
  }

  function markRare(node) {
    if (!node || node.nodeType !== 1 || !node.classList) return;
    if (!node.classList.contains('catch')) return;
    if (!RARE.test(node.className)) return;
    if (reduce) return;
    node.classList.add('rare-pop');
    setTimeout(function () { node.classList.remove('rare-pop'); }, 1100);
  }

  function watchCatches() {
    ['screen', 'sidepanel'].forEach(function (id) {
      var root = document.getElementById(id);
      if (!root) return;
      new MutationObserver(function (list) {
        for (var i = 0; i < list.length; i += 1) {
          var added = list[i].addedNodes;
          for (var j = 0; j < added.length; j += 1) markRare(added[j]);
        }
      }).observe(root, { childList: true, subtree: true });
    });
  }

  function ripple(e) {
    if (reduce) return;
    var t = e.target;
    if (!t || typeof t.closest !== 'function') return;
    t = t.closest('.btn, .iconbtn, .tab, .dock-item, .chipbtn, .seg');
    if (!t || t.disabled) return;
    var r = t.getBoundingClientRect();
    if (!r.width || !r.height) return;
    var size = Math.max(r.width, r.height) * 1.7;
    var dot = document.createElement('span');
    dot.className = 'ui-ripple';
    dot.style.width = size + 'px';
    dot.style.height = size + 'px';
    dot.style.left = (e.clientX - r.left - size / 2) + 'px';
    dot.style.top = (e.clientY - r.top - size / 2) + 'px';
    t.appendChild(dot);
    setTimeout(function () {
      if (dot.parentNode) dot.parentNode.removeChild(dot);
    }, 480);
  }

  watchHud();
  watchCatches();
  document.addEventListener('pointerdown', ripple);
}());
