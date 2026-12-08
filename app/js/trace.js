/* Space-time trace: the whole computation in one picture. Each row is a step
   (sampled when there are many), each column a cell of the tape; the line
   is the path of the head. Click a row to go to that step. */
(function () {
  'use strict';
  var TMS = window.TMS = window.TMS || {};
  var T = TMS.T || function (s) { return s; };
  var U = TMS.util;
  var E = TMS.engine;
  var BLANK = E.BLANK_CODE;
  var PALETTE = ['#2EF2A0', '#FF4D94', '#5CDBFF', '#FFC857', '#B18CFF', '#C8FF4D', '#FF8A5B', '#6EE7F0', '#F7A8FF', '#9DB4FF', '#FFE45C', '#7DFFB2'];
  var MAX_ROWS = 1400;
  var MAX_CELL = 26;
  var MAX_ROW_H = 24;

  function TraceView(host, app) {
    this.host = host;
    this.app = app;
    this.run = null;
    this.step = 0;
    this.tape = 0;
    this.dirty = true;
    this.data = null;
    var self = this;
    this.wrap = U.el('div.trace-wrap');
    this.head = U.el('div.trace-head');
    this.box = U.el('div.trace-canvas-box');
    this.canvas = U.el('canvas');
    this.tip = U.el('div.trace-tip', { hidden: true });
    this.empty = U.el('div.dg-empty', null, [U.icon('trace'), U.el('b', { text: T('Ancora niente da mostrare') }), U.el('span', { text: T('Esegui la macchina: qui vedrai tutta la computazione, un passo per riga.') })]);
    this.box.appendChild(this.canvas);
    this.box.appendChild(this.tip);
    this.box.appendChild(this.empty);
    this.wrap.appendChild(this.head);
    this.wrap.appendChild(this.box);
    host.appendChild(this.wrap);
    if (window.ResizeObserver) {
      var lw = 0;
      var lh = 0;
      new ResizeObserver(function () {
        var w = self.box.clientWidth;
        var h = self.box.clientHeight;
        if (!w || !h) { return; }
        if (w !== lw || h !== lh) { lw = w; lh = h; self.dirty = true; self.render(); }
      }).observe(this.box);
    }
    this.canvas.addEventListener('pointermove', function (e) { self.hover(e); });
    this.canvas.addEventListener('pointerleave', function () { self.tip.hidden = true; });
    this.canvas.addEventListener('click', function (e) {
      var hit = self.hit(e);
      if (hit && self.app.seek) { self.app.seek(hit.step); }
    });
  }

  TraceView.prototype.setRun = function (run) {
    this.run = run;
    if (run && this.tape >= run.rt.k) { this.tape = 0; }
    this.dirty = true;
    this.render();
  };

  TraceView.prototype.setStep = function (step) {
    this.step = step;
    if (this.data) { this.paint(); }
  };

  TraceView.prototype.visible = function () {
    return this.box.clientWidth > 0 && this.box.clientHeight > 0;
  };

  TraceView.prototype.colors = function () {
    var cs = getComputedStyle(this.host);
    function v(name, fb) { return (cs.getPropertyValue(name) || '').trim() || fb; }
    return {
      bg: v('--bg-2', '#07110C'),
      ink: v('--ink', '#E8F5EE'),
      muted: v('--muted', '#7C9387'),
      line: v('--line', 'rgba(255,255,255,.07)'),
      acc: v('--acc', '#2EF2A0'),
      pink: v('--pink', '#FF4D94'),
      light: document.documentElement.getAttribute('data-theme') === 'light'
    };
  };

  /* Replays the computation and samples the rows to draw. */
  TraceView.prototype.compute = function () {
    var run = this.run;
    var W = this.box.clientWidth;
    var H = this.box.clientHeight;
    var t = this.tape;
    var total = run.length;
    var end = run.front.tapes[t];
    var lo = Math.min(0, end.lo);
    var hi = Math.max(end.hi, run.inputs[t].length - 1, 0);
    var cols = hi - lo + 1;
    var cellW = Math.min(MAX_CELL, W / cols);
    var sampled = cellW < 1;
    var nCols = sampled ? Math.floor(W) : cols;
    var maxRows = Math.max(2, Math.min(MAX_ROWS, Math.floor(H / 2)));
    var nRows = Math.min(total + 1, maxRows);
    var rowH = Math.min(MAX_ROW_H, H / nRows);
    var stepsAt = new Float64Array(nRows);
    for (var i = 0; i < nRows; i++) { stepsAt[i] = nRows === 1 ? 0 : Math.round(i * total / (nRows - 1)); }
    var rows = [];
    var heads = new Int32Array(nRows);
    var states = new Array(nRows);
    var m = new E.Machine(run.rt, run.inputs);
    var row = 0;
    var symbols = new Map();
    function take() {
      var tape = m.tapes[t];
      var codes = new Uint16Array(nCols);
      for (var c = 0; c < nCols; c++) {
        var pos = sampled ? lo + Math.floor(c * cols / nCols) : lo + c;
        var code = tape.get(pos);
        codes[c] = code;
        if (code !== BLANK && !symbols.has(code)) { symbols.set(code, symbols.size); }
      }
      rows.push(codes);
      heads[row] = m.heads[t];
      states[row] = m.stateName();
      row++;
    }
    for (var s = 0; s <= total && row < nRows; s++) {
      while (row < nRows && stepsAt[row] === s) { take(); }
      if (s < total) { m.apply(run.trace[s]); }
    }
    var sorted = Array.from(symbols.keys()).sort(function (a, b) { return a - b; });
    var colorOf = new Map();
    sorted.forEach(function (code, i) { colorOf.set(code, PALETTE[i % PALETTE.length]); });
    var gridW = sampled ? W : cols * cellW;
    this.data = {
      W: W, H: H, lo: lo, hi: hi, cols: cols, nCols: nCols, sampled: sampled,
      cellW: sampled ? W / nCols : cellW, rowH: rowH, nRows: nRows, total: total,
      x0: Math.max(0, (W - gridW) / 2), stepsAt: stepsAt, rows: rows, heads: heads, states: states,
      colorOf: colorOf, symbols: sorted
    };
  };

  TraceView.prototype.render = function () {
    if (!this.visible()) { return; }
    var run = this.run;
    this.empty.hidden = !!run;
    this.canvas.hidden = !run;
    if (!run) { this.head.innerHTML = ''; this.data = null; return; }
    if (this.dirty) {
      this.dirty = false;
      this.compute();
      this.drawBase();
      this.renderHead();
    }
    this.paint();
  };

  TraceView.prototype.renderHead = function () {
    var self = this;
    var d = this.data;
    var run = this.run;
    this.head.innerHTML = '';
    if (run.rt.k > 1) {
      var sel = U.el('select.field', { 'aria-label': T('Nastro'), style: 'height:28px;font-family:var(--font-ui)' });
      for (var t = 0; t < run.rt.k; t++) { sel.appendChild(U.el('option', { value: t, text: T('Nastro ') + (t + 1) })); }
      sel.value = String(this.tape);
      sel.addEventListener('change', function () { self.tape = Number(sel.value); self.dirty = true; self.render(); });
      this.head.appendChild(sel);
    }
    var every = d.nRows > 1 ? d.total / (d.nRows - 1) : 1;
    this.head.appendChild(U.el('span', { text: U.plural(d.total, 'passo', 'passi') + T(' · celle da ') + d.lo + T(' a ') + d.hi + (every > 1.01 ? T(' · una riga ogni ') + U.fmt(Math.round(every)) + T(' passi') : '') }));
    var legend = U.el('span.legend');
    d.symbols.slice(0, 14).forEach(function (code) {
      var i = U.el('i');
      i.style.background = d.colorOf.get(code);
      legend.appendChild(U.el('span.sw', null, [i, String.fromCharCode(code)]));
    });
    if (d.symbols.length > 14) { legend.appendChild(U.el('span.sw', { text: '+' + (d.symbols.length - 14) })); }
    legend.appendChild(U.el('span.sw', null, [U.el('i', { style: 'background:var(--pink);height:3px;border-radius:2px' }), T('testina')]));
    this.head.appendChild(legend);
  };

  TraceView.prototype.drawBase = function () {
    var d = this.data;
    var dpr = window.devicePixelRatio || 1;
    var c = this.colors();
    var base = this.base || (this.base = document.createElement('canvas'));
    base.width = Math.max(1, Math.round(d.W * dpr));
    base.height = Math.max(1, Math.round(d.H * dpr));
    var g = base.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, d.W, d.H);
    var cw = d.cellW;
    var rh = d.rowH;
    var gap = cw >= 6 && rh >= 6 ? 1 : 0;
    var letters = cw >= 13 && rh >= 13;
    g.globalAlpha = c.light ? 0.9 : 0.82;
    for (var r = 0; r < d.nRows; r++) {
      var codes = d.rows[r];
      var y = r * rh;
      for (var i = 0; i < d.nCols; i++) {
        var code = codes[i];
        if (code === BLANK) { continue; }
        g.fillStyle = d.colorOf.get(code);
        g.fillRect(d.x0 + i * cw + gap / 2, y + gap / 2, Math.max(0.6, cw - gap), Math.max(0.6, rh - gap));
      }
    }
    g.globalAlpha = 1;
    if (letters) {
      g.fillStyle = '#04140C';
      g.font = '600 ' + Math.min(13, Math.floor(rh * 0.62)) + 'px "Martian Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      for (var r2 = 0; r2 < d.nRows; r2++) {
        for (var j = 0; j < d.nCols; j++) {
          var cd = d.rows[r2][j];
          if (cd !== BLANK) { g.fillText(String.fromCharCode(cd), d.x0 + j * cw + cw / 2, r2 * rh + rh / 2 + 0.5); }
        }
      }
    }
    // Cell 0 marker.
    if (!d.sampled && cw >= 4) {
      g.strokeStyle = c.line;
      g.lineWidth = 1;
      g.beginPath();
      var x0 = d.x0 + (0 - d.lo) * cw;
      g.moveTo(x0 + 0.5, 0);
      g.lineTo(x0 + 0.5, d.nRows * rh);
      g.stroke();
    }
    // Head path.
    g.strokeStyle = c.pink;
    g.lineWidth = rh >= 8 ? 2 : 1.5;
    g.lineJoin = 'round';
    g.beginPath();
    for (var k = 0; k < d.nRows; k++) {
      var hx = this.xOf(d.heads[k]);
      var hy = k * rh + rh / 2;
      if (k === 0) { g.moveTo(hx, hy); } else { g.lineTo(hx, hy); }
    }
    g.stroke();
    if (rh >= 8) {
      g.fillStyle = c.pink;
      for (var q = 0; q < d.nRows; q++) {
        g.beginPath();
        g.arc(this.xOf(d.heads[q]), q * rh + rh / 2, Math.min(3.5, rh / 4), 0, Math.PI * 2);
        g.fill();
      }
    }
    this.colorsCache = c;
  };

  TraceView.prototype.xOf = function (pos) {
    var d = this.data;
    if (d.sampled) { return d.x0 + ((pos - d.lo) / d.cols) * d.W; }
    return d.x0 + (pos - d.lo) * d.cellW + d.cellW / 2;
  };

  TraceView.prototype.rowOfStep = function (step) {
    var d = this.data;
    if (d.nRows <= 1 || !d.total) { return 0; }
    return Math.max(0, Math.min(d.nRows - 1, Math.round(step * (d.nRows - 1) / d.total)));
  };

  TraceView.prototype.paint = function () {
    var d = this.data;
    if (!d || !this.visible()) { return; }
    var dpr = window.devicePixelRatio || 1;
    var cv = this.canvas;
    var w = Math.round(d.W * dpr);
    var h = Math.round(d.H * dpr);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    var g = cv.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, h);
    g.drawImage(this.base, 0, 0);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    var c = this.colorsCache || this.colors();
    var r = this.rowOfStep(Math.min(this.step, d.total));
    var y = r * d.rowH;
    var bandH = Math.max(2, d.rowH);
    g.fillStyle = c.acc;
    g.globalAlpha = 0.16;
    g.fillRect(0, y, d.W, bandH);
    g.globalAlpha = 1;
    g.fillRect(0, y + bandH / 2 - 0.75, 6, 1.5);
    g.fillRect(d.W - 6, y + bandH / 2 - 0.75, 6, 1.5);
    var hx = this.xOf(d.heads[r]);
    g.beginPath();
    g.arc(hx, y + bandH / 2, Math.max(4, Math.min(7, d.rowH / 2.4)), 0, Math.PI * 2);
    g.fillStyle = c.acc;
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = c.bg;
    g.stroke();
  };

  TraceView.prototype.hit = function (e) {
    var d = this.data;
    if (!d) { return null; }
    var rect = this.canvas.getBoundingClientRect();
    var x = e.clientX - rect.left;
    var y = e.clientY - rect.top;
    var r = Math.floor(y / d.rowH);
    if (r < 0 || r >= d.nRows) { return null; }
    var col = Math.floor((x - d.x0) / d.cellW);
    var pos = null;
    var code = null;
    if (col >= 0 && col < d.nCols) {
      pos = d.sampled ? d.lo + Math.floor(col * d.cols / d.nCols) : d.lo + col;
      code = d.rows[r][col];
    }
    return { row: r, step: d.stepsAt[r], pos: pos, code: code, x: x, y: y };
  };

  TraceView.prototype.hover = function (e) {
    var h = this.hit(e);
    if (!h) { this.tip.hidden = true; return; }
    var d = this.data;
    var text = T('Passo ') + U.fmt(h.step) + T(' · stato ') + E.showState(d.states[h.row]) + T(' · testina in ') + d.heads[h.row];
    if (h.pos != null) { text += T(' · cella ') + h.pos + ': ' + (h.code === BLANK ? T('vuota') : String.fromCharCode(h.code)); }
    this.tip.textContent = text;
    this.tip.hidden = false;
    var bw = this.box.clientWidth;
    var tw = this.tip.offsetWidth;
    this.tip.style.left = Math.max(6, Math.min(bw - tw - 6, h.x + 14)) + 'px';
    this.tip.style.top = Math.max(6, h.y - 34) + 'px';
  };

  TraceView.prototype.refreshTheme = function () {
    if (!this.data) { return; }
    this.drawBase();
    this.paint();
  };

  TMS.TraceView = TraceView;
})();
