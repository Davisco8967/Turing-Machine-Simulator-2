/* Small DOM helpers shared by the TMS2 views: elements, icons, dialogs,
   menus, popovers, toasts, storage. */
(function () {
  'use strict';
  var TMS = window.TMS = window.TMS || {};
  var T = TMS.T || function (s) { return s; };
  var U = TMS.util = {};
  var SVGNS = 'http://www.w3.org/2000/svg';

  U.$ = function (id) { return document.getElementById(id); };

  /* el('div.card', {title: 'x', onclick: fn}, [children]) */
  U.el = function (spec, attrs, children) {
    var parts = spec.split('.');
    var node = document.createElement(parts[0] || 'div');
    if (parts.length > 1) { node.className = parts.slice(1).join(' '); }
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v == null || v === false) { return; }
        if (k === 'text') { node.textContent = v; }
        else if (k === 'html') { node.innerHTML = v; }
        else if (k.slice(0, 2) === 'on') { node.addEventListener(k.slice(2), v); }
        else if (k === 'style') { node.style.cssText = v; }
        else if (k === 'dataset') { Object.keys(v).forEach(function (d) { node.dataset[d] = v[d]; }); }
        else if (v === true) { node.setAttribute(k, ''); }
        else { node.setAttribute(k, v); }
      });
    }
    U.append(node, children);
    return node;
  };
  U.append = function (node, children) {
    if (children == null) { return node; }
    if (!Array.isArray(children)) { children = [children]; }
    children.forEach(function (c) {
      if (c == null || c === false) { return; }
      node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    });
    return node;
  };
  U.svg = function (tag, attrs, children) {
    var node = document.createElementNS(SVGNS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (attrs[k] == null) { return; }
        if (k === 'text') { node.textContent = attrs[k]; } else { node.setAttribute(k, attrs[k]); }
      });
    }
    if (children) { children.forEach(function (c) { if (c) { node.appendChild(c); } }); }
    return node;
  };
  U.icon = function (name, cls) {
    var s = document.createElementNS(SVGNS, 'svg');
    s.setAttribute('class', 'ic' + (cls ? ' ' + cls : ''));
    s.setAttribute('aria-hidden', 'true');
    var use = document.createElementNS(SVGNS, 'use');
    use.setAttribute('href', '#i-' + name);
    s.appendChild(use);
    return s;
  };
  U.setIcon = function (svgNode, name) {
    var use = svgNode.querySelector('use');
    if (use) { use.setAttribute('href', '#i-' + name); }
  };
  U.button = function (label, opts) {
    opts = opts || {};
    var b = U.el('button.' + (opts.cls || 'pill-btn'), { type: 'button', title: opts.title, onclick: opts.onclick, disabled: opts.disabled });
    if (opts.icon) { b.appendChild(U.icon(opts.icon)); }
    if (label) { b.appendChild(document.createTextNode(label)); }
    return b;
  };
  U.esc = function (s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  };
  U.fmt = function (n) { return Number(n).toLocaleString(TMS.lang === 'en' ? 'en-US' : 'it-IT'); };
  U.clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  U.debounce = function (fn, ms) {
    var t = null;
    var d = function () {
      var args = arguments;
      var self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms);
    };
    d.flush = function () { clearTimeout(t); fn(); };
    return d;
  };
  U.uid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); };
  U.plural = function (n, one, many) { return U.fmt(n) + ' ' + T(n === 1 ? one : many); };

  /* ---------- storage ---------- */
  var KEY = 'tms2.v1';
  U.load = function () {
    try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; }
  };
  U.save = function (data) {
    try { localStorage.setItem(KEY, JSON.stringify(data)); return true; } catch (e) { return false; }
  };

  /* ---------- toasts ---------- */
  U.toast = function (text, kind) {
    var box = U.$('toasts');
    var t = U.el('div.toast' + (kind ? '.' + kind : ''), null, [U.icon(kind === 'err' ? 'alert' : kind === 'info' ? 'info' : 'check'), text]);
    box.appendChild(t);
    setTimeout(function () {
      t.style.transition = 'opacity .3s, transform .3s';
      t.style.opacity = '0';
      t.style.transform = 'translateY(6px)';
      setTimeout(function () { t.remove(); }, 320);
    }, 2600);
  };

  /* ---------- dialog ---------- */
  var dialogOnClose = null;
  var lastFocus = null;
  U.openDialog = function (title, body, opts) {
    opts = opts || {};
    U.closePopover();
    U.closeMenu();
    var dlg = U.$('dialog');
    lastFocus = document.activeElement;
    U.$('dialogTitle').textContent = title;
    var b = U.$('dialogBody');
    b.innerHTML = '';
    if (typeof body === 'string') { b.innerHTML = body; } else if (body) { b.appendChild(body); }
    dlg.classList.toggle('narrow', !!opts.narrow);
    dlg.hidden = false;
    U.$('scrim').hidden = false;
    dialogOnClose = opts.onClose || null;
    b.scrollTop = 0;
    setTimeout(function () {
      var f = dlg.querySelector('[autofocus]') || U.$('dialogClose');
      if (f) { f.focus({ preventScroll: true }); }
    }, 30);
    return b;
  };
  U.closeDialog = function () {
    var dlg = U.$('dialog');
    if (dlg.hidden) { return false; }
    dlg.hidden = true;
    U.$('scrim').hidden = true;
    var cb = dialogOnClose;
    dialogOnClose = null;
    if (cb) { cb(); }
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus({ preventScroll: true }); } catch (e) { /* gone */ } }
    return true;
  };
  U.dialogOpen = function () { return !U.$('dialog').hidden; };

  U.confirm = function (title, text, okLabel, danger) {
    return new Promise(function (resolve) {
      var done = false;
      var body = U.el('div', null, [
        U.el('p.lead', { text: text }),
        U.el('div.pop-actions', null, [
          U.button(T('Annulla'), { onclick: function () { done = true; U.closeDialog(); resolve(false); } }),
          U.button(okLabel || T('Conferma'), { cls: 'pill-btn ' + (danger ? 'danger' : 'primary'), onclick: function () { done = true; U.closeDialog(); resolve(true); } })
        ])
      ]);
      U.openDialog(title, body, { narrow: true, onClose: function () { if (!done) { resolve(false); } } });
    });
  };

  U.prompt = function (title, label, value, check) {
    return new Promise(function (resolve) {
      var done = false;
      var input = U.el('input.field', { type: 'text', value: value || '', autofocus: true, spellcheck: 'false', autocomplete: 'off', style: 'width:100%;font-family:var(--font-ui);text-transform:none' });
      var err = U.el('p.small', { style: 'color:var(--red);margin:6px 0 0;min-height:18px' });
      function ok() {
        var v = input.value.trim();
        var problem = check ? check(v) : (v ? '' : T('Scrivi qualcosa.'));
        if (problem) { err.textContent = problem; input.focus(); return; }
        done = true;
        U.closeDialog();
        resolve(v);
      }
      input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); ok(); } });
      var body = U.el('div', null, [
        label ? U.el('p.lead', { text: label }) : null,
        input, err,
        U.el('div.pop-actions', null, [
          U.button(T('Annulla'), { onclick: function () { done = true; U.closeDialog(); resolve(null); } }),
          U.button('OK', { cls: 'pill-btn primary', onclick: ok })
        ])
      ]);
      U.openDialog(title, body, { narrow: true, onClose: function () { if (!done) { resolve(null); } } });
      setTimeout(function () { input.select(); }, 40);
    });
  };

  /* ---------- menu ---------- */
  var menuAnchor = null;
  U.openMenu = function (anchor, items) {
    var m = U.$('menu');
    if (!m.hidden && menuAnchor === anchor) { U.closeMenu(); return; }
    U.closePopover();
    m.innerHTML = '';
    items.forEach(function (it) {
      if (it === '-') { m.appendChild(U.el('hr')); return; }
      if (!it) { return; }
      var b = U.el('button', { type: 'button', role: 'menuitem', onclick: function () { U.closeMenu(); it.action(); } }, [U.icon(it.icon || 'right'), it.label]);
      if (it.kbd) { b.appendChild(U.el('kbd', { text: it.kbd })); }
      m.appendChild(b);
    });
    m.hidden = false;
    menuAnchor = anchor;
    var r = anchor.getBoundingClientRect();
    var mw = m.offsetWidth;
    var mh = m.offsetHeight;
    var left = Math.min(window.innerWidth - mw - 8, Math.max(8, r.right - mw));
    var top = r.bottom + 6;
    if (top + mh > window.innerHeight - 8) { top = Math.max(8, r.top - mh - 6); }
    m.style.left = left + 'px';
    m.style.top = top + 'px';
    var first = m.querySelector('button');
    if (first) { first.focus({ preventScroll: true }); }
  };
  U.closeMenu = function () {
    var m = U.$('menu');
    if (m.hidden) { return false; }
    m.hidden = true;
    menuAnchor = null;
    return true;
  };

  /* ---------- popover (positioned at a point or rect) ---------- */
  var popOnClose = null;
  U.openPopover = function (rect, content, opts) {
    opts = opts || {};
    U.closeMenu();
    var p = U.$('popover');
    if (!p.hidden) { U.closePopover(); }
    p.innerHTML = '';
    p.appendChild(content);
    p.classList.toggle('wide', !!(content.classList && content.classList.contains('wide')));
    p.hidden = false;
    popOnClose = opts.onClose || null;
    var pw = p.offsetWidth;
    var ph = p.offsetHeight;
    var x = rect.left + (rect.width || 0) / 2 - pw / 2;
    var y = rect.top + (rect.height || 0) + 10;
    if (y + ph > window.innerHeight - 10) { y = rect.top - ph - 10; }
    if (y < 10) { y = Math.max(10, window.innerHeight - ph - 10); }
    x = U.clamp(x, 10, window.innerWidth - pw - 10);
    p.style.left = x + 'px';
    p.style.top = y + 'px';
    var f = p.querySelector('[autofocus]');
    if (f) { setTimeout(function () { f.focus(); if (f.select) { f.select(); } }, 20); }
    return p;
  };
  U.closePopover = function () {
    var p = U.$('popover');
    if (p.hidden) { return false; }
    p.hidden = true;
    p.innerHTML = '';
    var cb = popOnClose;
    popOnClose = null;
    if (cb) { cb(); }
    return true;
  };
  U.popoverOpen = function () { return !U.$('popover').hidden; };

  document.addEventListener('pointerdown', function (e) {
    var m = U.$('menu');
    if (!m.hidden && !m.contains(e.target) && !(menuAnchor && menuAnchor.contains(e.target))) { U.closeMenu(); }
    var p = U.$('popover');
    if (!p.hidden && !p.contains(e.target) && !e.target.closest('[data-keep-popover]')) { U.closePopover(); }
  }, true);

  /* ---------- files ---------- */
  U.download = function (name, data, mime) {
    var blob = data instanceof Blob ? data : new Blob([data], { type: mime || 'text/plain;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  };
  U.pickFile = function (accept) {
    return new Promise(function (resolve) {
      var input = U.el('input', { type: 'file', accept: accept || '.txt,.tm,.mt,text/plain', style: 'display:none' });
      input.addEventListener('change', function () {
        var f = input.files && input.files[0];
        if (!f) { resolve(null); return; }
        var reader = new FileReader();
        reader.onload = function () { resolve({ name: f.name, text: String(reader.result) }); };
        reader.onerror = function () { resolve(null); };
        reader.readAsText(f);
        input.remove();
      });
      document.body.appendChild(input);
      input.click();
    });
  };
  U.copy = function (text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return fallback(); });
    }
    return Promise.resolve(fallback());
    function fallback() {
      var ta = U.el('textarea', { style: 'position:fixed;opacity:0' });
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove();
      return ok;
    }
  };

  U.timeAgo = function (ts) {
    var s = Math.round((Date.now() - ts) / 1000);
    if (s < 60) { return T('adesso'); }
    var m = Math.round(s / 60);
    if (m < 60) { return m + T(' min fa'); }
    var h = Math.round(m / 60);
    if (h < 24) { return h + (h === 1 ? T(' ora fa') : T(' ore fa')); }
    var d = Math.round(h / 24);
    if (d < 30) { return d + (d === 1 ? T(' giorno fa') : T(' giorni fa')); }
    return new Date(ts).toLocaleDateString('it-IT');
  };

  U.celebrate = function () {
    if (document.body.classList.contains('reduce-motion') || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) { return; }
    var box = U.el('div.celebrate');
    var colors = ['#2EF2A0', '#FF4D94', '#5CDBFF', '#FFC857', '#C8FF4D'];
    for (var i = 0; i < 70; i++) {
      var c = U.el('i');
      c.style.left = (Math.random() * 100) + 'vw';
      c.style.background = colors[i % colors.length];
      c.style.animationDelay = (Math.random() * 0.4) + 's';
      c.style.setProperty('--dx', ((Math.random() - 0.5) * 200) + 'px');
      c.style.setProperty('--rot', ((Math.random() - 0.5) * 1080) + 'deg');
      box.appendChild(c);
    }
    document.body.appendChild(box);
    setTimeout(function () { box.remove(); }, 2400);
  };
})();
