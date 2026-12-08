/* State diagram: one node per state, one arrow per pair of states with all
   the rules on its label. It lights up while the machine runs and it can be
   edited: drag the states, drag from the + of a state to create a
   transition, click an arrow to change or delete its rules, click a state
   to rename it. Every change is written back into the quintuples. */
(function () {
  'use strict';
  var TMS = window.TMS = window.TMS || {};
  var T = TMS.T || function (s) { return s; };
  var U = TMS.util;
  var E = TMS.engine;
  var NODE_H = 52;
  var LABEL_LINE = 17;
  var MAX_LABEL_LINES = 7;

  var measureCtx = null;
  function textWidth(text, font) {
    if (!measureCtx) { measureCtx = document.createElement('canvas').getContext('2d'); }
    measureCtx.font = font;
    return measureCtx.measureText(text).width;
  }

  function sym(s) { return E.showSymbol(s); }
  function stateLabel(s) { return E.showState(s); }
  function moveChar(m) { return m < 0 ? '<' : m > 0 ? '>' : '-'; }

  /* Point on the border of a pill-shaped node, in the direction of (tx, ty). */
  function border(node, tx, ty) {
    var dx = tx - node.x;
    var dy = ty - node.y;
    var len = Math.hypot(dx, dy) || 1;
    var ux = dx / len;
    var uy = dy / len;
    var hh = node.h / 2;
    var a = Math.max(0, node.w / 2 - hh);
    if (Math.abs(uy) > 1e-6) {
      var t = hh / Math.abs(uy);
      if (Math.abs(t * ux) <= a) { return { x: node.x + t * ux, y: node.y + t * uy }; }
    }
    var cx = ux >= 0 ? a : -a;
    var b = ux * cx;
    var t2 = b + Math.sqrt(Math.max(0, b * b - cx * cx + hh * hh));
    return { x: node.x + t2 * ux, y: node.y + t2 * uy };
  }

  function quad(p0, c, p2, t) {
    var mt = 1 - t;
    return { x: mt * mt * p0.x + 2 * mt * t * c.x + t * t * p2.x, y: mt * mt * p0.y + 2 * mt * t * c.y + t * t * p2.y };
  }

  function distToSegment(p, a, b) {
    var dx = b.x - a.x;
    var dy = b.y - a.y;
    var l2 = dx * dx + dy * dy || 1;
    var t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  }

  function DiagramView(host, app) {
    this.host = host;
    this.app = app;
    this.program = null;
    this.nodes = new Map();
    this.edges = new Map();
    this.view = { x: 0, y: 0, s: 1 };
    this.run = null;
    this.fitted = false;
    this.connectFrom = null;
    this.selected = null;
    this.build();
  }

  DiagramView.prototype.build = function () {
    var self = this;
    this.svg = U.svg('svg', { 'aria-label': T('Diagramma degli stati'), role: 'img' });
    var defs = U.svg('defs');
    [['arrow', 'mk-normal'], ['arrow-last', 'mk-last'], ['arrow-sel', 'mk-sel']].forEach(function (m) {
      var marker = U.svg('marker', { id: 'dg-' + m[0], viewBox: '0 0 10 10', refX: '8.5', refY: '5', markerWidth: '8', markerHeight: '8', orient: 'auto-start-reverse', markerUnits: 'userSpaceOnUse' });
      marker.appendChild(U.svg('path', { d: 'M0 0.8 L9.5 5 L0 9.2 L2.2 5 Z', 'class': m[1] }));
      defs.appendChild(marker);
    });
    this.svg.appendChild(defs);
    this.vp = U.svg('g', { 'class': 'dg-viewport' });
    this.gEdges = U.svg('g');
    this.gNodes = U.svg('g');
    this.rubber = U.svg('path', { 'class': 'dg-rubber', d: '' });
    this.vp.appendChild(this.gEdges);
    this.vp.appendChild(this.gNodes);
    this.vp.appendChild(this.rubber);
    this.svg.appendChild(this.vp);
    this.host.appendChild(this.svg);
    var style = document.createElement('style');
    style.textContent = '.mk-normal{fill:var(--line-3)}.mk-last{fill:var(--pink)}.mk-sel{fill:var(--cyan)}';
    this.svg.appendChild(style);

    this.emptyEl = U.el('div.dg-empty', { hidden: true });
    this.host.appendChild(this.emptyEl);
    this.help = U.el('div.dg-help', null, [
      U.el('span', null, [U.icon('hand'), T('Trascina gli stati')]),
      U.el('span', null, [U.icon('plus'), T('Trascina dal + per una nuova transizione')]),
      U.el('span', null, [U.icon('edit'), T('Clicca una freccia per modificarla')])
    ]);
    this.host.appendChild(this.help);
    var zoom = U.el('div.dg-zoom', null, [
      U.button('', { cls: 'icon-btn sm', icon: 'minus', title: T('Riduci'), onclick: function () { self.zoomBy(1 / 1.25); } }),
      U.button('', { cls: 'icon-btn sm', icon: 'fit', title: T('Adatta alla finestra'), onclick: function () { self.fit(true); } }),
      U.button('', { cls: 'icon-btn sm', icon: 'plus', title: T('Ingrandisci'), onclick: function () { self.zoomBy(1.25); } })
    ]);
    this.host.appendChild(zoom);

    this.bindPointer();
    if (window.ResizeObserver) {
      var lastW = 0;
      var lastH = 0;
      new ResizeObserver(function () {
        var w = self.host.clientWidth;
        var h = self.host.clientHeight;
        if (!w || !h) { return; }
        if (!self.fitted || (lastW && (Math.abs(w - lastW) > 40 || Math.abs(h - lastH) > 40) && self.autoFit)) { self.fit(false); }
        lastW = w;
        lastH = h;
      }).observe(this.host);
    }
  };

  DiagramView.prototype.applyView = function () {
    this.vp.setAttribute('transform', 'translate(' + this.view.x.toFixed(1) + ',' + this.view.y.toFixed(1) + ') scale(' + this.view.s.toFixed(4) + ')');
  };

  DiagramView.prototype.toLocal = function (clientX, clientY) {
    var r = this.svg.getBoundingClientRect();
    return { x: (clientX - r.left - this.view.x) / this.view.s, y: (clientY - r.top - this.view.y) / this.view.s };
  };

  DiagramView.prototype.zoomBy = function (f, cx, cy) {
    var r = this.svg.getBoundingClientRect();
    if (cx == null) { cx = r.width / 2; cy = r.height / 2; }
    var s = U.clamp(this.view.s * f, 0.15, 3);
    f = s / this.view.s;
    this.view.x = cx - (cx - this.view.x) * f;
    this.view.y = cy - (cy - this.view.y) * f;
    this.view.s = s;
    this.autoFit = false;
    this.applyView();
  };

  DiagramView.prototype.bounds = function () {
    var b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    this.nodes.forEach(function (n) {
      b.x0 = Math.min(b.x0, n.x - n.w / 2 - 50);
      b.x1 = Math.max(b.x1, n.x + n.w / 2 + 10);
      b.y0 = Math.min(b.y0, n.y - n.h / 2 - 20);
      b.y1 = Math.max(b.y1, n.y + n.h / 2 + 10);
    });
    this.edges.forEach(function (e) {
      if (!e.box) { return; }
      b.x0 = Math.min(b.x0, e.box.x);
      b.x1 = Math.max(b.x1, e.box.x + e.box.w);
      b.y0 = Math.min(b.y0, e.box.y);
      b.y1 = Math.max(b.y1, e.box.y + e.box.h);
    });
    if (!isFinite(b.x0)) { b = { x0: -100, y0: -60, x1: 100, y1: 60 }; }
    return b;
  };

  DiagramView.prototype.fit = function (animate) {
    var w = this.host.clientWidth;
    var h = this.host.clientHeight;
    if (!w || !h) { return; }
    var b = this.bounds();
    var pad = 36;
    var s = Math.min((w - pad * 2) / (b.x1 - b.x0), (h - pad * 2 - 24) / (b.y1 - b.y0));
    s = U.clamp(s, 0.2, document.body.classList.contains('lim') ? 1.7 : 1.25);
    this.view.s = s;
    this.view.x = w / 2 - ((b.x0 + b.x1) / 2) * s;
    this.view.y = (h - 24) / 2 - ((b.y0 + b.y1) / 2) * s;
    this.fitted = true;
    this.autoFit = true;
    if (animate) {
      this.vp.style.transition = 'transform .35s cubic-bezier(.2,.8,.2,1)';
      var vp = this.vp;
      setTimeout(function () { vp.style.transition = ''; }, 400);
    }
    this.applyView();
  };

  /* Keep the current state visible while the machine runs. */
  DiagramView.prototype.ensureVisible = function (name) {
    var n = this.nodes.get(name);
    if (!n) { return; }
    var w = this.host.clientWidth;
    var h = this.host.clientHeight;
    var sx = n.x * this.view.s + this.view.x;
    var sy = n.y * this.view.s + this.view.y;
    var m = 60;
    if (sx < m || sx > w - m || sy < m || sy > h - m) {
      this.view.x += w / 2 - sx;
      this.view.y += h / 2 - sy;
      this.vp.style.transition = 'transform .4s cubic-bezier(.2,.8,.2,1)';
      var vp = this.vp;
      setTimeout(function () { vp.style.transition = ''; }, 450);
      this.applyView();
    }
  };

  /* ---------- data ---------- */

  DiagramView.prototype.setProgram = function (program, saved) {
    this.program = program;
    var self = this;
    var states = program.states.slice();
    var active = program.active;
    var pairsMap = new Map();
    active.forEach(function (ri) {
      var r = program.rules[ri];
      var key = r.state + '\u0000' + r.next;
      if (!pairsMap.has(key)) { pairsMap.set(key, { from: r.state, to: r.next, rules: [] }); }
      pairsMap.get(key).rules.push(ri);
    });
    var pairs = [];
    pairsMap.forEach(function (e) { pairs.push([e.from, e.to]); });
    var font = '600 15px "Martian Mono", monospace';
    var maxW = 0;
    var sizes = new Map();
    states.forEach(function (s) {
      var w = Math.max(NODE_H, Math.ceil(textWidth(stateLabel(s), font)) + 30);
      sizes.set(s, w);
      maxW = Math.max(maxW, w);
    });
    var placed = TMS.layout.place(states, pairs, E.INITIAL_STATE, saved, { dx: Math.max(200, maxW + 140), dy: 132 });
    this.nodes = new Map();
    states.forEach(function (s) {
      var p = placed.positions.get(s);
      self.nodes.set(s, { name: s, x: p.x, y: p.y, w: sizes.get(s), h: NODE_H });
    });
    this.edges = pairsMap;
    this.render();
    if (placed.changed && this.app.saveLayout) { this.app.saveLayout(this.positions(), true); }
    if (!this.fitted || this.autoFit) { this.fit(false); }
  };

  DiagramView.prototype.positions = function () {
    var out = {};
    this.nodes.forEach(function (n) { out[n.name] = [Math.round(n.x), Math.round(n.y)]; });
    return out;
  };

  DiagramView.prototype.relayout = function () {
    if (!this.program) { return; }
    this.setProgram(this.program, {});
    this.fit(true);
    if (this.app.saveLayout) { this.app.saveLayout(this.positions(), false); }
  };

  /* ---------- labels ---------- */

  DiagramView.prototype.labelLines = function (edge) {
    var p = this.program;
    var lines = [];
    var bySource = new Map();
    edge.rules.forEach(function (ri) {
      var r = p.rules[ri];
      var src = p.sourceRules[r.source];
      if (src.rules.length > 1) {
        if (!bySource.has(r.source)) { bySource.set(r.source, []); lines.push({ source: r.source, rules: bySource.get(r.source) }); }
        bySource.get(r.source).push(ri);
      } else {
        lines.push({ rule: ri, rules: [ri] });
      }
    });
    var k = p.tapes;
    return lines.map(function (ln) {
      if (ln.source != null) {
        var spans = p.sourceRules[ln.source].spans;
        var t = function (i) { return spans[i] ? spans[i].text.toUpperCase() : '?'; };
        var reads = [];
        var writes = [];
        var moves = [];
        for (var i = 0; i < k; i++) {
          reads.push(t(1 + i));
          writes.push(t(2 + k + i));
          moves.push(t(2 + 2 * k + i));
        }
        return { r: reads.join(','), w: writes.join(','), m: moves.join(','), rules: ln.rules, cls: true };
      }
      var r = p.rules[ln.rule];
      return { r: r.read.map(sym).join(','), w: r.write.map(sym).join(','), m: r.move.map(moveChar).join(','), rules: ln.rules };
    });
  };

  /* ---------- render ---------- */

  DiagramView.prototype.render = function () {
    var self = this;
    this.gEdges.innerHTML = '';
    this.gNodes.innerHTML = '';
    var p = this.program;
    var labelFont = '500 12px "Martian Mono", monospace';

    this.edges.forEach(function (edge, key) {
      var a = self.nodes.get(edge.from);
      var b = self.nodes.get(edge.to);
      if (!a || !b) { return; }
      var g = U.svg('g', { 'class': 'dg-edge', 'data-key': key });
      var lines = self.labelLines(edge);
      edge.lines = lines;
      var shown = lines.slice(0, MAX_LABEL_LINES);
      var more = lines.length - shown.length;
      var texts = shown.map(function (l) { return l.r + '/' + l.w + ' ' + l.m; });
      if (more > 0) { texts.push('+' + more + T(' regole')); }
      var lw = 0;
      texts.forEach(function (t) { lw = Math.max(lw, textWidth(t, labelFont)); });
      lw = Math.ceil(lw) + 16;
      var lh = texts.length * LABEL_LINE + 8;
      var d;
      var lx;
      var ly;
      if (a === b) {
        var top = a.y - a.h / 2;
        var sx = a.x - Math.min(16, a.w / 4);
        var ex = a.x + Math.min(16, a.w / 4);
        d = 'M' + sx + ' ' + (top + 2) + ' C' + (a.x - 46) + ' ' + (top - 62) + ' ' + (a.x + 46) + ' ' + (top - 62) + ' ' + ex + ' ' + (top + 1);
        lx = a.x;
        ly = top - 54 - lh / 2;
      } else {
        var reverse = self.edges.has(edge.to + '\u0000' + edge.from);
        var mx = (a.x + b.x) / 2;
        var my = (a.y + b.y) / 2;
        var dx = b.x - a.x;
        var dy = b.y - a.y;
        var len = Math.hypot(dx, dy) || 1;
        var nx = dy / len;
        var ny = -dx / len;
        var bend = reverse ? 34 : 0;
        if (!reverse) {
          var blocked = false;
          self.nodes.forEach(function (n) {
            if (n !== a && n !== b && distToSegment(n, a, b) < n.h / 2 + 14) { blocked = true; }
          });
          if (blocked) { bend = Math.min(90, 40 + len * 0.12); }
        }
        var c = { x: mx + nx * bend * 2, y: my + ny * bend * 2 };
        var s0 = border(a, c.x, c.y);
        var e0 = border(b, c.x, c.y);
        var back = Math.hypot(e0.x - c.x, e0.y - c.y) || 1;
        var e1 = { x: e0.x + (c.x - e0.x) / back * 2, y: e0.y + (c.y - e0.y) / back * 2 };
        d = 'M' + s0.x.toFixed(1) + ' ' + s0.y.toFixed(1) + ' Q' + c.x.toFixed(1) + ' ' + c.y.toFixed(1) + ' ' + e1.x.toFixed(1) + ' ' + e1.y.toFixed(1);
        var mid = quad(s0, c, e1, 0.5);
        lx = mid.x;
        ly = mid.y;
      }
      var hit = U.svg('path', { 'class': 'hit', d: d });
      var line = U.svg('path', { 'class': 'line', d: d, 'marker-end': 'url(#dg-arrow)' });
      g.appendChild(hit);
      g.appendChild(line);
      var box = { x: lx - lw / 2, y: ly - lh / 2, w: lw, h: lh };
      edge.box = box;
      g.appendChild(U.svg('rect', { 'class': 'lbl-bg', x: box.x, y: box.y, width: lw, height: lh, rx: 8 }));
      var text = U.svg('text', { 'class': 'lbl', x: lx, y: box.y + 4 + LABEL_LINE / 2 });
      edge.tspans = [];
      shown.forEach(function (l, i) {
        var t = U.svg('tspan', { x: lx, dy: i === 0 ? 0 : LABEL_LINE });
        t.appendChild(U.svg('tspan', { 'class': 'r', text: l.r }));
        t.appendChild(U.svg('tspan', { 'class': 's', text: '/' }));
        t.appendChild(U.svg('tspan', { 'class': 'w', text: l.w }));
        t.appendChild(U.svg('tspan', { 'class': 'm', text: ' ' + l.m }));
        text.appendChild(t);
        edge.tspans.push({ el: t, rules: l.rules });
      });
      if (more > 0) {
        text.appendChild(U.svg('tspan', { x: lx, dy: LABEL_LINE, 'class': 's', text: '+' + more + T(' regole') }));
      }
      g.appendChild(text);
      edge.el = g;
      edge.line = line;
      self.gEdges.appendChild(g);
    });

    // Start arrow into the initial state.
    var init = this.nodes.get(E.INITIAL_STATE);
    if (init) {
      var sx0 = init.x - init.w / 2 - 44;
      this.gEdges.appendChild(U.svg('path', { 'class': 'dg-start', d: 'M' + sx0 + ' ' + init.y + ' L' + (init.x - init.w / 2 - 4) + ' ' + init.y, 'marker-end': 'url(#dg-arrow)' }));
      this.gEdges.appendChild(U.svg('text', { 'class': 'dg-start-lbl', x: sx0, y: init.y - 9, text: T('inizio') }));
    }

    var finals = new Set(p.finalStates);
    this.nodes.forEach(function (n) {
      var cls = 'dg-node' + (n.name === E.INITIAL_STATE ? ' initial' : '') + (finals.has(n.name) && n.name !== E.INITIAL_STATE ? ' final' : '') + (!p.reachable.has(n.name) ? ' unreachable' : '');
      var g = U.svg('g', { 'class': cls, transform: 'translate(' + n.x + ',' + n.y + ')' });
      g.appendChild(U.svg('rect', { 'class': 'halo', x: -n.w / 2 - 10, y: -n.h / 2 - 10, width: n.w + 20, height: n.h + 20, rx: n.h / 2 + 10 }));
      g.appendChild(U.svg('rect', { 'class': 'body', x: -n.w / 2, y: -n.h / 2, width: n.w, height: n.h, rx: n.h / 2 }));
      if (finals.has(n.name)) {
        g.appendChild(U.svg('rect', { 'class': 'ring', x: -n.w / 2 + 4.5, y: -n.h / 2 + 4.5, width: n.w - 9, height: n.h - 9, rx: n.h / 2 - 4.5 }));
      }
      g.appendChild(U.svg('text', { 'class': 'name', text: stateLabel(n.name) }));
      var handle = U.svg('circle', { 'class': 'dg-handle', cx: n.w / 2 + 2, cy: 0, r: 8 });
      g.appendChild(handle);
      g.appendChild(U.svg('path', { d: 'M' + (n.w / 2 - 2) + ' 0h8M' + (n.w / 2 + 2) + ' -4v8', stroke: 'var(--acc-ink)', 'stroke-width': 2, 'stroke-linecap': 'round', 'pointer-events': 'none', 'class': 'dg-handle-plus', opacity: 0 }));
      n.el = g;
      n.handle = handle;
      g.__node = n;
      self.gNodes.appendChild(g);
    });
    this.gNodes.querySelectorAll('.dg-node').forEach(function (g) {
      g.addEventListener('pointerenter', function () { var pl = g.querySelector('.dg-handle-plus'); if (pl) { pl.setAttribute('opacity', 1); } });
      g.addEventListener('pointerleave', function () { var pl = g.querySelector('.dg-handle-plus'); if (pl && !g.classList.contains('selected')) { pl.setAttribute('opacity', 0); } });
    });

    var onlyInitial = this.nodes.size === 1 && this.edges.size === 0;
    this.emptyEl.hidden = !onlyInitial;
    if (onlyInitial) {
      this.emptyEl.innerHTML = '';
      U.append(this.emptyEl, [U.icon('graph'), U.el('b', { text: T('Il diagramma si disegna da solo') }), U.el('span', { text: T('Scrivi le quintuple a sinistra, oppure trascina dal + dello stato 0 per creare la prima transizione.') })]);
    }
    this.applyRun();
  };

  /* run = { current: name, last: ruleIndex, next: ruleIndex, halted } */
  DiagramView.prototype.setRun = function (run, follow) {
    this.run = run;
    this.applyRun();
    if (follow && run && run.current != null) { this.ensureVisible(run.current); }
  };

  DiagramView.prototype.applyRun = function () {
    var run = this.run;
    var p = this.program;
    if (!p) { return; }
    var self = this;
    this.nodes.forEach(function (n) {
      if (!n.el) { return; }
      n.el.classList.toggle('current', !!run && run.current === n.name);
      n.el.classList.toggle('selected', self.selected === 'n:' + n.name || self.connectFrom === n.name);
    });
    this.edges.forEach(function (e, key) {
      if (!e.el) { return; }
      var isLast = !!run && run.last >= 0 && e.rules.indexOf(run.last) !== -1;
      var sel = self.selected === 'e:' + key;
      e.el.classList.toggle('last', isLast);
      e.el.classList.toggle('selected', sel);
      e.line.setAttribute('marker-end', isLast ? 'url(#dg-arrow-last)' : sel ? 'url(#dg-arrow-sel)' : 'url(#dg-arrow)');
      (e.tspans || []).forEach(function (t) {
        var hot = isLast && t.rules.indexOf(run.last) !== -1;
        t.el.querySelectorAll('tspan').forEach(function (x) { x.classList.toggle('hot', hot); });
      });
      if (isLast) { e.el.parentNode.appendChild(e.el); }
    });
  };

  /* ---------- pointer interaction ---------- */

  DiagramView.prototype.bindPointer = function () {
    var self = this;
    var svg = this.svg;
    var pointers = new Map();
    var mode = null;

    svg.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 && e.pointerType === 'mouse') { return; }
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        var pts = Array.from(pointers.values());
        mode = { type: 'pinch', d: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y), s: self.view.s };
        return;
      }
      var target = e.target;
      var nodeEl = target.closest && target.closest('.dg-node');
      var edgeEl = target.closest && target.closest('.dg-edge');
      svg.setPointerCapture(e.pointerId);
      if (nodeEl && target.classList.contains('dg-handle')) {
        mode = { type: 'connect', from: nodeEl.__node, x: e.clientX, y: e.clientY, moved: false };
      } else if (nodeEl) {
        var n = nodeEl.__node;
        mode = { type: 'node', node: n, x: e.clientX, y: e.clientY, nx: n.x, ny: n.y, moved: false };
      } else if (edgeEl) {
        mode = { type: 'edge', key: edgeEl.getAttribute('data-key'), x: e.clientX, y: e.clientY, moved: false };
      } else {
        mode = { type: 'pan', x: e.clientX, y: e.clientY, vx: self.view.x, vy: self.view.y, moved: false };
      }
    });

    svg.addEventListener('pointermove', function (e) {
      if (!pointers.has(e.pointerId)) { return; }
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (!mode) { return; }
      if (mode.type === 'pinch' && pointers.size === 2) {
        var pts = Array.from(pointers.values());
        var d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        var r = svg.getBoundingClientRect();
        var cx = (pts[0].x + pts[1].x) / 2 - r.left;
        var cy = (pts[0].y + pts[1].y) / 2 - r.top;
        self.zoomBy((mode.s * d / mode.d) / self.view.s, cx, cy);
        return;
      }
      var dx = e.clientX - mode.x;
      var dy = e.clientY - mode.y;
      if (!mode.moved && Math.hypot(dx, dy) > 4) { mode.moved = true; }
      if (!mode.moved) { return; }
      if (mode.type === 'pan') {
        self.host.classList.add('panning');
        self.view.x = mode.vx + dx;
        self.view.y = mode.vy + dy;
        self.autoFit = false;
        self.applyView();
      } else if (mode.type === 'node') {
        mode.node.x = mode.nx + dx / self.view.s;
        mode.node.y = mode.ny + dy / self.view.s;
        self.renderKeepingRun();
      } else if (mode.type === 'connect') {
        var pt = self.toLocal(e.clientX, e.clientY);
        var a = mode.from;
        self.rubber.setAttribute('d', 'M' + (a.x + a.w / 2) + ' ' + a.y + ' L' + pt.x + ' ' + pt.y);
        var over = document.elementFromPoint(e.clientX, e.clientY);
        var ov = over && over.closest && over.closest('.dg-node');
        self.gNodes.querySelectorAll('.dg-node.drop').forEach(function (x) { x.classList.remove('drop'); });
        if (ov) { ov.classList.add('drop'); }
      }
    });

    function end(e) {
      if (!pointers.has(e.pointerId)) { return; }
      pointers.delete(e.pointerId);
      if (!mode) { return; }
      var m = mode;
      if (m.type === 'pinch') {
        if (pointers.size === 0) { mode = null; }
        return;
      }
      mode = null;
      self.host.classList.remove('panning');
      if (m.type === 'pan' && !m.moved) {
        if (self.connectFrom) {
          var pt0 = self.toLocal(e.clientX, e.clientY);
          var from0 = self.nodes.get(self.connectFrom);
          self.connectFrom = null;
          self.applyRun();
          if (from0) { self.askNewTransition(from0, null, e.clientX, e.clientY, pt0); }
          return;
        }
        self.selected = null;
        self.applyRun();
        U.closePopover();
      } else if (m.type === 'node') {
        if (m.moved) {
          if (self.app.saveLayout) { self.app.saveLayout(self.positions(), false); }
        } else if (self.connectFrom) {
          var src = self.nodes.get(self.connectFrom);
          self.connectFrom = null;
          self.applyRun();
          if (src) { self.askNewTransition(src, m.node, e.clientX, e.clientY); }
        } else {
          self.openNode(m.node, e.clientX, e.clientY);
        }
      } else if (m.type === 'edge' && !m.moved) {
        self.openEdge(m.key, e.clientX, e.clientY);
      } else if (m.type === 'connect') {
        self.rubber.setAttribute('d', '');
        self.gNodes.querySelectorAll('.dg-node.drop').forEach(function (x) { x.classList.remove('drop'); });
        var over = document.elementFromPoint(e.clientX, e.clientY);
        var ov = over && over.closest && over.closest('.dg-node');
        if (ov) {
          self.askNewTransition(m.from, ov.__node, e.clientX, e.clientY);
        } else if (m.moved) {
          self.askNewTransition(m.from, null, e.clientX, e.clientY, self.toLocal(e.clientX, e.clientY));
        } else {
          self.startConnect(m.from);
        }
      }
    }
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);
    svg.addEventListener('wheel', function (e) {
      e.preventDefault();
      var r = svg.getBoundingClientRect();
      var f = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0018));
      self.zoomBy(f, e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
  };

  DiagramView.prototype.renderKeepingRun = function () {
    var now = performance.now();
    if (this.lastRender && now - this.lastRender < 12) { return; }
    this.lastRender = now;
    this.render();
  };

  DiagramView.prototype.startConnect = function (node) {
    this.connectFrom = node.name;
    this.selected = null;
    U.closePopover();
    this.applyRun();
    U.toast(T('Tocca lo stato di arrivo, oppure uno spazio vuoto per un nuovo stato'), 'info');
  };

  /* ---------- popovers ---------- */

  DiagramView.prototype.openNode = function (node, x, y) {
    var self = this;
    var p = this.program;
    this.selected = 'n:' + node.name;
    this.applyRun();
    var out = (p.outgoing.get(node.name) || []).length;
    var notes = [];
    if (node.name === E.INITIAL_STATE) { notes.push(T('È lo stato iniziale: la macchina parte da qui.')); }
    if (p.finalStates.indexOf(node.name) !== -1) { notes.push(T('Nessuna regola esce da questo stato: se la macchina ci arriva, si ferma.')); }
    if (!p.reachable.has(node.name)) { notes.push(T('Partendo dallo stato 0 non si arriva mai qui.')); }
    var box = U.el('div', null, [
      U.el('h4', null, [T('Stato'), U.el('span.chip.chip-state', { text: stateLabel(node.name) })]),
      U.el('p.pop-note', { text: (out ? U.plural(out, T('regola esce'), T('regole escono')) + T(' da questo stato. ') : '') + notes.join(' ') }),
      U.el('div.pop-actions', { style: 'justify-content:flex-start;flex-wrap:wrap' }, [
        U.button(T('Nuova transizione'), { cls: 'pill-btn primary', icon: 'plus', onclick: function () { self.startConnect(node); } }),
        U.button(T('Rinomina'), { icon: 'edit', onclick: function () { U.closePopover(); self.app.renameState(node.name); } }),
        out || this.hasIncoming(node.name) ? U.button(T('Elimina'), { cls: 'pill-btn danger', icon: 'trash', onclick: function () { U.closePopover(); self.app.deleteState(node.name); } }) : null
      ])
    ]);
    U.openPopover({ left: x, top: y, width: 0, height: 0 }, box, { onClose: function () { if (self.selected === 'n:' + node.name) { self.selected = null; self.applyRun(); } } });
  };

  DiagramView.prototype.hasIncoming = function (name) {
    var p = this.program;
    return p.active.some(function (ri) { return p.rules[ri].next === name; });
  };

  DiagramView.prototype.openEdge = function (key, x, y) {
    var self = this;
    var edge = this.edges.get(key);
    if (!edge) { return; }
    this.selected = 'e:' + key;
    this.applyRun();
    var p = this.program;
    var list = U.el('div.pop-rules');
    (edge.lines || this.labelLines(edge)).forEach(function (l) {
      var ri = l.rules[0];
      var r = p.rules[ri];
      var row = U.el('div.pop-rule', null, [
        U.el('span', { html: '<span style="color:var(--t-sym)">' + U.esc(l.r) + '</span><span style="color:var(--faint)"> / </span><span style="color:var(--t-sym)">' + U.esc(l.w) + '</span> <b style="color:var(--t-move)">' + U.esc(l.m) + '</b>' }),
        U.el('span.ln', { text: T('riga ') + (r.line + 1) }),
        l.cls ? null : U.button('', { cls: 'icon-btn sm', icon: 'edit', title: T('Modifica'), onclick: function () { self.editRule(ri, x, y); } }),
        U.button('', { cls: 'icon-btn sm', icon: l.cls ? 'right' : 'trash', title: l.cls ? T('Vai alla riga') : T('Elimina'), onclick: function () {
          U.closePopover();
          if (l.cls) { self.app.gotoRule(ri); } else { self.app.deleteRule(ri); }
        } })
      ]);
      list.appendChild(row);
    });
    var box = U.el('div', null, [
      U.el('h4', null, [U.el('span.chip.chip-state', { text: stateLabel(edge.from) }), U.icon('right'), U.el('span.chip.chip-state', { text: stateLabel(edge.to) })]),
      list,
      edge.lines && edge.lines.some(function (l) { return l.cls; }) ? U.el('p.pop-note', { text: T('Le regole con una classe di caratteri, come [AB], si modificano nel codice.') }) : null,
      U.el('div.pop-actions', null, [
        U.button(T('Aggiungi regola'), { icon: 'plus', onclick: function () { self.askNewTransition(self.nodes.get(edge.from), self.nodes.get(edge.to), x, y); } })
      ])
    ]);
    U.openPopover({ left: x, top: y, width: 0, height: 0 }, box, { onClose: function () { if (self.selected === 'e:' + key) { self.selected = null; self.applyRun(); } } });
  };

  DiagramView.prototype.askNewTransition = function (from, to, x, y, at) {
    var self = this;
    var p = this.program;
    var form = TMS.ruleForm({
      program: p,
      tapes: p.tapes,
      from: from.name,
      to: to ? to.name : null,
      newState: !to,
      caseSensitive: p.caseSensitive,
      onSubmit: function (rule) {
        if (at && !self.nodes.has(rule.next)) {
          var pos = self.positions();
          pos[rule.next] = [Math.round(at.x), Math.round(at.y)];
          if (self.app.saveLayout) { self.app.saveLayout(pos, true); }
        }
        return self.app.addRule(rule);
      }
    });
    U.openPopover({ left: x, top: y, width: 0, height: 0 }, form);
  };

  DiagramView.prototype.editRule = function (ri, x, y) {
    var self = this;
    var p = this.program;
    var r = p.rules[ri];
    var form = TMS.ruleForm({
      program: p,
      tapes: p.tapes,
      from: r.state,
      to: r.next,
      rule: r,
      caseSensitive: p.caseSensitive,
      onSubmit: function (rule) { return self.app.updateRule(ri, rule); },
      onDelete: function () { self.app.deleteRule(ri); }
    });
    U.openPopover({ left: x, top: y, width: 0, height: 0 }, form);
  };

  /* ---------- export ---------- */

  DiagramView.prototype.exportSVG = function () {
    var b = this.bounds();
    var pad = 24;
    var w = Math.ceil(b.x1 - b.x0 + pad * 2);
    var h = Math.ceil(b.y1 - b.y0 + pad * 2);
    var clone = this.svg.cloneNode(true);
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', w);
    clone.setAttribute('height', h);
    clone.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    var vp = clone.querySelector('.dg-viewport');
    vp.setAttribute('transform', 'translate(' + (pad - b.x0) + ',' + (pad - b.y0) + ')');
    clone.querySelectorAll('.dg-handle, .dg-handle-plus, .dg-rubber, .halo').forEach(function (n) { n.remove(); });
    var cs = getComputedStyle(document.documentElement);
    var v = function (name) { return cs.getPropertyValue(name).trim(); };
    var css = [
      'svg{background:' + v('--bg') + '}',
      '.dg-node .body{fill:' + v('--surface-2') + ';stroke:' + v('--ink-2') + ';stroke-width:1.5}',
      '.dg-node .ring{fill:none;stroke:' + v('--pink') + ';stroke-width:1.2}',
      '.dg-node .name{fill:' + v('--ink') + ';font:600 15px "Martian Mono",ui-monospace,monospace;text-anchor:middle;dominant-baseline:central}',
      '.dg-node.current .body{fill:' + v('--acc') + ';stroke:' + v('--acc') + '}',
      '.dg-node.current .name{fill:' + v('--acc-ink') + '}',
      '.dg-edge path.line{fill:none;stroke:' + v('--ink-2') + ';stroke-width:1.6}',
      '.dg-edge path.hit{display:none}',
      '.dg-edge.last path.line{stroke:' + v('--pink') + ';stroke-width:2.4}',
      '.dg-edge .lbl-bg{fill:' + v('--surface') + ';stroke:' + v('--line-2') + '}',
      '.dg-edge .lbl{fill:' + v('--ink-2') + ';font:500 12px "Martian Mono",ui-monospace,monospace;text-anchor:middle;dominant-baseline:central}',
      '.dg-edge .lbl .r,.dg-edge .lbl .w{fill:' + v('--t-sym') + '}.dg-edge .lbl .m{fill:' + v('--t-move') + ';font-weight:700}.dg-edge .lbl .s{fill:' + v('--muted') + '}',
      '.dg-start{stroke:' + v('--ink-2') + ';stroke-width:1.8;fill:none}.dg-start-lbl{fill:' + v('--muted') + ';font:600 10px sans-serif;letter-spacing:.1em;text-transform:uppercase}',
      '.mk-normal{fill:' + v('--ink-2') + '}.mk-last{fill:' + v('--pink') + '}.mk-sel{fill:' + v('--cyan') + '}'
    ].join('\n');
    clone.querySelectorAll('style').forEach(function (s) { s.remove(); });
    var st = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    st.textContent = css;
    clone.insertBefore(st, clone.firstChild);
    return { text: new XMLSerializer().serializeToString(clone), width: w, height: h };
  };

  DiagramView.prototype.exportPNG = function () {
    var out = this.exportSVG();
    return new Promise(function (resolve) {
      var img = new Image();
      var url = URL.createObjectURL(new Blob([out.text], { type: 'image/svg+xml' }));
      img.onload = function () {
        var scale = 2;
        var c = document.createElement('canvas');
        c.width = out.width * scale;
        c.height = out.height * scale;
        var ctx = c.getContext('2d');
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0);
        URL.revokeObjectURL(url);
        c.toBlob(function (blob) { resolve(blob); }, 'image/png');
      };
      img.onerror = function () { URL.revokeObjectURL(url); resolve(null); };
      img.src = url;
    });
  };

  /* ---------- rule form (shared with the table) ---------- */

  var STATE_BAD = /[,()[\]{}\\\s-]/;

  function escapeSymbol(ch) {
    if (ch === '' || ch === ' ') { return '-'; }
    if (',()[]{}\\^-'.indexOf(ch) !== -1) { return '\\' + ch; }
    return ch;
  }

  function nextFreeState(p) {
    var used = new Set(p.states);
    for (var i = 1; i < 1000; i++) { if (!used.has(String(i))) { return String(i); } }
    return 'Q' + Date.now() % 1000;
  }

  /* opts: program, tapes, from, to, rule (to edit), preset (values for a new
     rule), toDefault, newState, caseSensitive, onSubmit(rule) → string|true, onDelete */
  TMS.ruleForm = function (opts) {
    var p = opts.program;
    var k = opts.tapes || 1;
    var cs = !!opts.caseSensitive;
    var rule = opts.rule;
    var init = rule || opts.preset || null;
    var norm = function (s) { return cs ? s : s.toUpperCase(); };
    var reads = [];
    var writes = [];
    var moves = [];
    var form = U.el('form.pop-form' + (k > 2 ? '.wide' : ''), { autocomplete: 'off' });
    var toChip = null;
    var title = U.el('h4', null, [
      U.el('span.pop-title', { text: rule ? T('Modifica la regola') : T('Nuova regola') }),
      U.el('span.pop-path', null, [
        U.el('span.chip.chip-state.from', { text: stateLabel(opts.from), title: stateLabel(opts.from) }),
        U.icon('right'),
        toChip = U.el('span.chip.chip-state', { text: opts.to != null ? stateLabel(opts.to) : '?', title: opts.to != null ? stateLabel(opts.to) : null })
      ])
    ]);
    form.appendChild(title);
    function charInput(value, label, autofocus) {
      var inp = U.el('input.field.ch', { type: 'text', maxlength: 1, placeholder: '-', value: value === ' ' ? '' : (value || ''), 'aria-label': label, autofocus: autofocus || null, });
      inp.addEventListener('focus', function () { inp.select(); });
      inp.addEventListener('input', function () { check(); });
      return inp;
    }
    var readRow = U.el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' });
    var writeRow = U.el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' });
    var moveRow = U.el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' });
    for (var t = 0; t < k; t++) {
      var ri = charInput(init ? init.read[t] : '', T('Simbolo letto') + (k > 1 ? T(' sul nastro ') + (t + 1) : ''), t === 0 && !opts.preset);
      var wi = charInput(init ? init.write[t] : '', T('Simbolo scritto') + (k > 1 ? T(' sul nastro ') + (t + 1) : ''), t === 0 && !!opts.preset);
      reads.push(ri);
      writes.push(wi);
      readRow.appendChild(ri);
      writeRow.appendChild(wi);
      var seg = U.el('div.seg', { role: 'radiogroup', 'aria-label': T('Movimento') + (k > 1 ? T(' nastro ') + (t + 1) : '') });
      var current = init ? init.move[t] : 1;
      [[-1, '<', T('Sinistra')], [0, '-', T('Ferma')], [1, '>', T('Destra')]].forEach(function (m) {
        var b = U.el('button', { type: 'button', title: m[2], text: m[1], 'class': m[0] === current ? 'on' : '' });
        b.addEventListener('click', function () {
          seg.querySelectorAll('button').forEach(function (x) { x.classList.remove('on'); });
          b.classList.add('on');
          seg.dataset.value = m[0];
        });
        seg.appendChild(b);
      });
      seg.dataset.value = current;
      moves.push(seg);
      moveRow.appendChild(seg);
    }
    form.appendChild(U.el('div.pop-row', null, [U.el('label', { text: T('Leggo') }), readRow]));
    form.appendChild(U.el('div.pop-row', null, [U.el('label', { text: T('Scrivo') }), writeRow]));
    form.appendChild(U.el('div.pop-row', null, [U.el('label', { text: T('Mi sposto') }), moveRow]));
    var listId = 'states-' + Math.random().toString(36).slice(2, 7);
    var dl = U.el('datalist', { id: listId });
    p.states.forEach(function (s) { dl.appendChild(U.el('option', { value: stateLabel(s) })); });
    var toInput = U.el('input.field', { type: 'text', list: listId, value: opts.to != null ? stateLabel(opts.to) : opts.toDefault != null ? stateLabel(opts.toDefault) : nextFreeState(p), 'aria-label': T('Stato di arrivo'), style: 'width:100%;max-width:200px' });
    toInput.addEventListener('input', check);
    function syncChip() { toChip.textContent = toInput.value.trim() ? (cs ? toInput.value.trim() : toInput.value.trim().toUpperCase()) : '?'; toChip.title = toChip.textContent; }
    toInput.addEventListener('input', syncChip);
    syncChip();
    form.appendChild(U.el('div.pop-row', null, [U.el('label', { text: T('Vado in') }), U.el('div', null, [toInput, dl])]));
    var note = U.el('p.pop-note');
    form.appendChild(note);
    var actions = U.el('div.pop-actions');
    if (opts.onDelete) {
      actions.appendChild(U.button('', { cls: 'icon-btn sm', icon: 'trash', title: T('Elimina la regola'), onclick: function () { U.closePopover(); opts.onDelete(); } }));
      actions.appendChild(U.el('span.grow'));
    }
    actions.appendChild(U.button(T('Annulla'), { onclick: function () { U.closePopover(); } }));
    var submit = U.el('button.pill-btn.primary', { type: 'submit' }, [U.icon('check'), rule ? T('Salva') : T('Aggiungi')]);
    actions.appendChild(submit);
    form.appendChild(actions);

    function values() {
      return {
        state: opts.from,
        read: reads.map(function (i) { var v = i.value; return v === '' || v === '-' ? ' ' : norm(v); }),
        next: norm(toInput.value.trim()),
        nextTyped: toInput.value.trim(),
        write: writes.map(function (i) { var v = i.value; return v === '' || v === '-' ? ' ' : norm(v); }),
        move: moves.map(function (s) { return Number(s.dataset.value); })
      };
    }
    function check() {
      var v = values();
      var msg = '';
      var bad = false;
      if (!v.next) { msg = T('Scrivi lo stato di arrivo.'); bad = true; }
      else if (STATE_BAD.test(v.next)) { msg = T('Il nome di uno stato non può contenere spazi, trattini, virgole o parentesi.'); bad = true; }
      else {
        var key = v.state + '\u0000' + v.read.join('\u0000');
        var clash = p.active.find(function (ri2) {
          var r2 = p.rules[ri2];
          return r2 !== rule && r2.state + '\u0000' + r2.read.join('\u0000') === key;
        });
        if (clash != null && (!rule || clash !== rule.index)) {
          msg = T('C\'è già una regola per lo stato «') + stateLabel(v.state) + T('» che legge «') + v.read.map(sym).join(', ') + T('» (riga ') + (p.rules[clash].line + 1) + T('): verrà sostituita.');
        } else if (opts.newState || !p.stateIndex.has(v.next)) {
          msg = p.stateIndex.has(v.next) ? '' : T('Verrà creato il nuovo stato «') + v.next + '».';
        } else {
          msg = T('Lascia vuoto per la cella vuota (-).');
        }
      }
      note.textContent = msg;
      note.style.color = bad ? 'var(--red)' : '';
      submit.disabled = bad;
      return !bad;
    }
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!check()) { return; }
      var res = opts.onSubmit(values());
      if (res === true || res == null) { U.closePopover(); }
      else if (typeof res === 'string') { note.textContent = res; note.style.color = 'var(--red)'; }
    });
    check();
    return form;
  };

  function stateText(name) {
    return String(name).replace(/[,()[\]{}\\]/g, function (c) { return '\\' + c; }).replace(/ /g, '-');
  }
  TMS.stateText = stateText;
  /* spell = { state, next }: how to write the state names (already escaped). */
  TMS.ruleText = function (rule, spell) {
    spell = spell || {};
    var parts = [spell.state || stateText(rule.state)].concat(rule.read.map(escapeSymbol), [spell.next || stateText(rule.next)], rule.write.map(escapeSymbol), rule.move.map(moveChar));
    return '(' + parts.join(', ') + ')';
  };
  TMS.stateNameProblem = function (name) {
    if (!name) { return T('Scrivi un nome.'); }
    if (STATE_BAD.test(name)) { return T('Il nome non può contenere spazi, trattini, virgole o parentesi.'); }
    return '';
  };

  TMS.DiagramView = DiagramView;
})();
