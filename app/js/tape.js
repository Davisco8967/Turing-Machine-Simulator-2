/* The tape on stage: cells slide under a fixed head, the reader above the
   head shows the state. One row per tape. The view can be dragged to look
   around; it snaps back to the head when the machine moves. */
(function () {
  'use strict';
  var TMS = window.TMS = window.TMS || {};
  var T = TMS.T || function (s) { return s; };
  var U = TMS.util;
  var BLANK = 32;

  function TapeView(host, opts) {
    this.host = host;
    this.opts = opts || {};
    this.rows = [];
    this.k = 0;
    this.width = 0;
    this.snapshot = null;
    var self = this;
    if (window.ResizeObserver) {
      new ResizeObserver(function () {
        var w = self.host.clientWidth;
        if (w !== self.width) { self.width = w; self.measure(); self.redraw(); }
      }).observe(host);
    }
  }

  TapeView.prototype.measure = function () {
    var cs = getComputedStyle(this.host);
    this.cellW = parseFloat(cs.getPropertyValue('--cell-w')) || 54;
    this.cellH = parseFloat(cs.getPropertyValue('--cell-h')) || 62;
    this.gap = parseFloat(cs.getPropertyValue('--cell-gap')) || 6;
    this.pitch = this.cellW + this.gap;
    this.width = this.host.clientWidth;
  };

  TapeView.prototype.setTapes = function (k) {
    if (k === this.k) { return; }
    this.k = k;
    this.host.innerHTML = '';
    this.rows = [];
    for (var t = 0; t < k; t++) { this.rows.push(this.buildRow(t, k)); }
    this.measure();
  };

  TapeView.prototype.buildRow = function (t, k) {
    var self = this;
    var row = { t: t, offset: 0, cells: [], center: null };
    row.el = U.el('div.tape', { dataset: { tape: t } });
    row.win = U.el('div.tape-window');
    row.strip = U.el('div.tape-strip');
    row.win.appendChild(row.strip);
    row.el.appendChild(row.win);
    row.frame = U.el('div.tape-frame');
    row.el.appendChild(row.frame);
    if (t === 0) {
      row.reader = U.el('div.reader', null, [
        U.el('div.reader-box', null, [
          U.el('div', null, [U.el('div.reader-lbl', { text: T('Stato') })]),
          row.stateEl = U.el('div.reader-state', { text: '0' }),
          U.icon('flag', 'reader-flag')
        ]),
        U.el('div.reader-stem')
      ]);
      row.frame.appendChild(row.reader);
    }
    if (k > 1) { row.el.appendChild(U.el('div.tape-tag', { text: 'N' + (t + 1) })); }
    var left = U.el('button.tape-nav.l', { type: 'button', title: T('Guarda a sinistra'), onclick: function () { self.scrollBy(row, -5); } }, [U.icon('left')]);
    var right = U.el('button.tape-nav.r', { type: 'button', title: T('Guarda a destra'), onclick: function () { self.scrollBy(row, 5); } }, [U.icon('right')]);
    row.recenter = U.el('button.recenter', { type: 'button', hidden: true, text: T('Torna alla testina'), onclick: function () { self.recenter(row); } });
    row.el.appendChild(left);
    row.el.appendChild(right);
    row.el.appendChild(row.recenter);
    this.host.appendChild(row.el);
    this.bindDrag(row);
    return row;
  };

  TapeView.prototype.bindDrag = function (row) {
    var self = this;
    var start = null;
    row.win.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) { return; }
      start = { x: e.clientX, offset: row.offset, id: e.pointerId, moved: false };
      row.win.setPointerCapture(e.pointerId);
    });
    row.win.addEventListener('pointermove', function (e) {
      if (!start || e.pointerId !== start.id) { return; }
      var dx = e.clientX - start.x;
      if (Math.abs(dx) > 3) { start.moved = true; row.win.classList.add('dragging'); }
      row.offset = start.offset - dx / self.pitch;
      self.drawRow(row, false);
    });
    function end(e) {
      if (!start || e.pointerId !== start.id) { return; }
      start = null;
      row.win.classList.remove('dragging');
      row.offset = Math.round(row.offset);
      self.drawRow(row, true);
    }
    row.win.addEventListener('pointerup', end);
    row.win.addEventListener('pointercancel', end);
    row.win.addEventListener('wheel', function (e) {
      var d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : (e.shiftKey ? e.deltaY : 0);
      if (!d) { return; }
      e.preventDefault();
      row.offset += d / self.pitch;
      self.drawRow(row, false);
      clearTimeout(row.wheelT);
      row.wheelT = setTimeout(function () { row.offset = Math.round(row.offset); self.drawRow(row, true); }, 140);
    }, { passive: false });
  };

  TapeView.prototype.scrollBy = function (row, cells) {
    row.offset = Math.round(row.offset) + cells;
    this.drawRow(row, true);
  };
  TapeView.prototype.recenter = function (row) {
    row.offset = 0;
    this.drawRow(row, true);
  };

  /* snap = { machine-like: tapes[t].get(p), heads, stateName, halted }
     info = { animate, duration, written: [pos|null per tape] } */
  TapeView.prototype.show = function (snap, info) {
    info = info || {};
    this.snapshot = snap;
    if (!this.width) { this.measure(); }
    for (var t = 0; t < this.rows.length; t++) {
      var row = this.rows[t];
      var prevHead = row.head;
      row.head = snap.heads[t];
      var follow = info.follow !== false;
      if (follow) { row.offset = 0; }
      var delta = prevHead == null ? 0 : row.head - prevHead;
      var animate = !!info.animate && follow && Math.abs(delta) === 1;
      this.drawRow(row, false, animate ? delta : 0, info.duration);
      if (info.written && info.written[t] != null) { this.flash(row, info.written[t]); }
    }
    var r0 = this.rows[0];
    if (r0 && r0.stateEl) {
      var name = String(snap.state).replace(/ /g, '-');
      if (r0.stateEl.textContent !== name) {
        r0.stateEl.textContent = name;
        if (info.animate) {
          r0.stateEl.classList.remove('bump');
          void r0.stateEl.offsetWidth;
          r0.stateEl.classList.add('bump');
        }
      }
    }
  };

  TapeView.prototype.redraw = function () {
    for (var t = 0; t < this.rows.length; t++) { this.drawRow(this.rows[t], false); }
  };

  TapeView.prototype.drawRow = function (row, smooth, slide, duration) {
    var snap = this.snapshot;
    if (!snap || !this.width) { return; }
    var tape = snap.tapes[row.t];
    var pitch = this.pitch;
    var center = row.head + row.offset;
    var half = Math.ceil(this.width / pitch / 2) + 2;
    var base = Math.floor(center) - half;
    var count = half * 2 + 2;
    while (row.cells.length < count) {
      var c = U.el('div.cell', null, [U.el('span.sym'), U.el('span.idx')]);
      row.strip.appendChild(c);
      row.cells.push(c);
    }
    while (row.cells.length > count) { row.cells.pop().remove(); }
    for (var i = 0; i < count; i++) {
      var p = base + i;
      var cell = row.cells[i];
      var code = tape.get(p);
      var blank = code === BLANK;
      var sym = blank ? '' : String.fromCharCode(code);
      if (cell.dataset.pos !== String(p)) {
        cell.dataset.pos = p;
        cell.classList.remove('written');
      }
      if (cell.firstChild.textContent !== sym) { cell.firstChild.textContent = sym; }
      cell.lastChild.textContent = p;
      cell.classList.toggle('blank', blank);
      cell.classList.toggle('zero', p === 0);
      cell.style.left = (i * pitch) + 'px';
    }
    var x = this.width / 2 - this.cellW / 2 - (center - base) * pitch;
    var strip = row.strip;
    if (slide) {
      strip.style.transition = 'none';
      strip.style.transform = 'translate3d(' + (x + slide * pitch) + 'px,0,0)';
      void strip.offsetWidth;
      strip.style.transition = 'transform ' + Math.max(60, duration || 220) + 'ms cubic-bezier(.25,.8,.25,1)';
      strip.style.transform = 'translate3d(' + x + 'px,0,0)';
    } else {
      strip.style.transition = smooth ? 'transform 260ms cubic-bezier(.25,.8,.25,1)' : 'none';
      strip.style.transform = 'translate3d(' + x + 'px,0,0)';
    }
    row.recenter.hidden = Math.round(row.offset) === 0;
  };

  TapeView.prototype.flash = function (row, pos) {
    for (var i = 0; i < row.cells.length; i++) {
      if (row.cells[i].dataset.pos === String(pos)) {
        var c = row.cells[i];
        c.classList.remove('written');
        void c.offsetWidth;
        c.classList.add('written');
        return;
      }
    }
  };

  TMS.TapeView = TapeView;
})();
