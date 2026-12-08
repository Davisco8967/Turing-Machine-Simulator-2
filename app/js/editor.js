/* Code editor for quintuples: a transparent textarea over a highlighted
   copy of the text, with line numbers, the rule being executed, and errors
   underlined where they are. */
(function () {
  'use strict';
  var TMS = window.TMS = window.TMS || {};
  var T = TMS.T || function (s) { return s; };
  var U = TMS.util;
  var uidx = TMS.engine.unescapedIndexOf;
  var PAD_X = 14;
  var PAD_Y = 14;

  function esc(s) { return s.replace(/[&<>]/g, function (c) { return c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;'; }); }
  function span(cls, text) { return text ? '<span class="tk-' + cls + '">' + esc(text) + '</span>' : ''; }

  /* Split the inside of a rule on unescaped commas. */
  function splitFields(inner) {
    var out = [];
    var start = 0;
    var i = -1;
    while ((i = uidx(inner, ',', i + 1)) !== -1) {
      out.push(inner.slice(start, i));
      start = i + 1;
    }
    out.push(inner.slice(start));
    return out;
  }

  function fieldType(idx, k, nf) {
    if (idx === 0) { return 'st'; }
    if (idx <= k) { return 'sy'; }
    if (idx === k + 1) { return 'st'; }
    if (idx <= 2 * k + 1) { return 'sy'; }
    if (idx <= 3 * k + 1) { return 'mv'; }
    return nf > 3 * k + 2 ? 'bad' : 'sy';
  }

  function fieldHtml(text, type) {
    var m = /^(\s*)([\s\S]*?)(\s*)$/.exec(text);
    var lead = m[1];
    var body = m[2];
    var tail = m[3];
    var out = lead;
    if (type === 'mv') {
      if (body === '<' || body === '>' || body === '-') { out += span('mv', body); }
      else if (/^[[{]/.test(body)) { out += classHtml(body, 'mv'); }
      else { out += span('bad', body); }
      return out + tail;
    }
    if (type === 'bad') { return out + span('bad', body) + tail; }
    if (type === 'sy' && body === '-') { return out + span('bl', body) + tail; }
    out += classHtml(body, type);
    return out + tail;
  }

  function classHtml(body, type) {
    var out = '';
    var buf = '';
    function flush() { if (buf) { out += span(type, buf); buf = ''; } }
    for (var i = 0; i < body.length; i++) {
      var c = body.charAt(i);
      if (c === '\\' && i + 1 < body.length) {
        flush();
        out += span('esc', body.substr(i, 2));
        i++;
      } else if (c === '[' || c === ']' || c === '{' || c === '}' || c === '^') {
        flush();
        out += span('cl', c);
      } else if (c === '.' && body.charAt(i + 1) === '.') {
        flush();
        out += span('cl', '..');
        i++;
      } else if (c === '-' && type === 'sy') {
        flush();
        out += span('bl', c);
      } else {
        buf += c;
      }
    }
    flush();
    return out;
  }

  function highlightLine(line) {
    var out = '';
    var i = 0;
    var n = line.length;
    while (i < n) {
      var c = line.charAt(i);
      if (c === ' ' || c === '\t') {
        var j = i;
        while (j < n && (line.charAt(j) === ' ' || line.charAt(j) === '\t')) { j++; }
        out += line.slice(i, j);
        i = j;
      } else if (c === '#') {
        out += span('com', line.slice(i));
        break;
      } else if (c === '(') {
        var close = uidx(line.slice(i + 1), ')');
        var end = close === -1 ? n : i + 1 + close;
        var fields = splitFields(line.slice(i + 1, end));
        var nf = fields.length;
        var k = (nf >= 8 && (nf - 2) % 3 === 0) ? (nf - 2) / 3 : 1;
        out += span('p', '(');
        for (var f = 0; f < fields.length; f++) {
          if (f > 0) { out += span('p', ','); }
          out += fieldHtml(fields[f], fieldType(f, k, nf));
        }
        if (close !== -1) { out += span('p', ')'); }
        i = close === -1 ? n : end + 1;
      } else {
        out += span('bad', line.slice(i));
        break;
      }
    }
    return out;
  }

  function Editor(host, opts) {
    this.opts = opts || {};
    this.host = host;
    this.value = '';
    this.lineStarts = [0];
    this.diags = [];
    this.active = null;
    this.charW = 8.4;
    this.lineH = 24;
    this.caretLine = 0;
    this.build();
  }

  Editor.prototype.build = function () {
    var self = this;
    var host = this.host;
    host.innerHTML = '';
    this.gutter = U.el('div.ed-gutter', { 'aria-hidden': 'true' });
    this.gutterIn = U.el('div.ed-gutter-in');
    this.gutter.appendChild(this.gutterIn);
    this.scroll = U.el('div.ed-scroll');
    this.area = U.el('div.ed-area');
    this.marks = U.el('div.ed-marks', { 'aria-hidden': 'true' });
    this.hl = U.el('pre.ed-hl', { 'aria-hidden': 'true' });
    this.ta = U.el('textarea.ed-input', { spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', wrap: 'off', 'aria-label': T('Quintuple della macchina'), 'data-gramm': 'false' });
    this.empty = U.el('div.ed-empty', { html: T('Scrivi qui le quintuple, una o più per riga:<br><b>(stato, letto, nuovo stato, scritto, movimento)</b><br>Per esempio <b>(0, 1, 0, 0, &gt;)</b>. Le righe che iniziano con <b>#</b> sono commenti.') });
    this.measure = U.el('span', { style: 'position:absolute;visibility:hidden;white-space:pre;left:-9999px;top:0', text: 'MMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMM' });
    this.area.appendChild(this.marks);
    this.area.appendChild(this.hl);
    this.area.appendChild(this.ta);
    this.area.appendChild(this.empty);
    this.scroll.appendChild(this.area);
    host.appendChild(this.gutter);
    host.appendChild(this.scroll);
    host.appendChild(this.measure);

    this.ta.addEventListener('input', function () { self.onInput(); });
    this.ta.addEventListener('keydown', function (e) { self.onKey(e); });
    ['keyup', 'click', 'select', 'focus'].forEach(function (ev) {
      self.ta.addEventListener(ev, function () { self.onCaret(); });
    });
    document.addEventListener('selectionchange', function () {
      if (document.activeElement === self.ta) { self.onCaret(); }
    });
    this.scroll.addEventListener('scroll', function () {
      self.gutterIn.style.transform = 'translateY(' + (-self.scroll.scrollTop) + 'px)';
    });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { self.remeasure(); });
    }
    if (window.ResizeObserver) {
      new ResizeObserver(function () { self.layoutMarks(); }).observe(this.scroll);
    }
    this.remeasure();
  };

  Editor.prototype.remeasure = function () {
    var r = this.measure.getBoundingClientRect();
    if (r.width > 0) { this.charW = r.width / 50; }
    var lh = parseFloat(getComputedStyle(this.host).lineHeight);
    if (lh > 0) { this.lineH = lh; }
    this.layoutMarks();
  };

  Editor.prototype.getValue = function () { return this.ta.value; };

  Editor.prototype.setValue = function (text, keepScroll) {
    this.ta.value = text;
    this.value = text;
    if (!keepScroll) {
      this.scroll.scrollTop = 0;
      this.scroll.scrollLeft = 0;
    }
    this.render();
  };

  Editor.prototype.onInput = function () {
    this.value = this.ta.value;
    this.render();
    this.ensureCaretVisible();
    if (this.opts.onChange) { this.opts.onChange(this.value); }
    this.onCaret();
  };

  Editor.prototype.computeLines = function () {
    var v = this.value;
    var starts = [0];
    for (var i = 0; i < v.length; i++) { if (v.charCodeAt(i) === 10) { starts.push(i + 1); } }
    this.lineStarts = starts;
  };

  Editor.prototype.lineOf = function (offset) {
    var s = this.lineStarts;
    var lo = 0;
    var hi = s.length - 1;
    while (lo < hi) {
      var mid = (lo + hi + 1) >> 1;
      if (s[mid] <= offset) { lo = mid; } else { hi = mid - 1; }
    }
    return lo;
  };

  Editor.prototype.lineText = function (line) {
    var s = this.lineStarts;
    var a = s[line];
    var b = line + 1 < s.length ? s[line + 1] - 1 : this.value.length;
    return this.value.slice(a, b);
  };

  /* Visual column of an offset (tabs are 4 wide). */
  Editor.prototype.colOf = function (offset) {
    var line = this.lineOf(offset);
    var start = this.lineStarts[line];
    var col = 0;
    for (var i = start; i < offset; i++) {
      col = this.value.charCodeAt(i) === 9 ? (Math.floor(col / 4) + 1) * 4 : col + 1;
    }
    return col;
  };

  Editor.prototype.render = function () {
    this.computeLines();
    var lines = this.value.split('\n');
    var html = '';
    for (var i = 0; i < lines.length; i++) {
      html += highlightLine(lines[i]) + '\n';
    }
    this.hl.innerHTML = html;
    this.empty.hidden = this.value.length > 0;
    this.renderGutter();
    this.layoutMarks();
  };

  Editor.prototype.renderGutter = function () {
    var count = this.lineStarts.length;
    var lineClass = {};
    this.diags.forEach(function (d) {
      if (d.line < 0) { return; }
      var cls = d.severity === 'error' ? 'err' : d.severity === 'warning' ? 'warn' : '';
      if (cls && lineClass[d.line] !== 'err') { lineClass[d.line] = cls; }
    });
    var activeLine = this.active ? this.active.line : -1;
    var html = '';
    for (var i = 0; i < count; i++) {
      var cls = 'ed-ln' + (i === activeLine ? ' active' : '') + (lineClass[i] ? ' ' + lineClass[i] : '');
      html += '<div class="' + cls + '">' + (i + 1) + '</div>';
    }
    this.gutterIn.innerHTML = html;
    this.gutter.style.width = Math.max(46, 24 + String(count).length * this.charW * 0.86) + 'px';
  };

  Editor.prototype.layoutMarks = function () {
    var self = this;
    var lh = this.lineH;
    var cw = this.charW;
    var html = '';
    function band(line, cls) {
      return '<div class="ed-band ' + cls + '" style="top:' + (PAD_Y + line * lh) + 'px"></div>';
    }
    if (document.activeElement === this.ta) { html += band(this.caretLine, 'caret'); }
    this.diags.forEach(function (d) {
      if (d.line < 0 || d.line >= self.lineStarts.length) { return; }
      if (d.severity === 'error') { html += band(d.line, 'err'); }
      else if (d.severity === 'warning') { html += band(d.line, 'warn'); }
    });
    if (this.active && this.active.line < this.lineStarts.length) {
      html += band(this.active.line, 'active' + (this.active.done ? ' done' : ''));
      if (this.active.from != null && this.active.multi) {
        var a = this.colOf(this.active.from);
        var b = this.colOf(this.active.to);
        html += '<div class="ed-rule" style="top:' + (PAD_Y + this.active.line * lh) + 'px;left:' + (PAD_X + a * cw - 3) + 'px;width:' + ((b - a) * cw + 6) + 'px"></div>';
      }
    }
    this.diags.forEach(function (d) {
      if (d.line < 0 || d.line >= self.lineStarts.length) { return; }
      var lineEnd = d.line + 1 < self.lineStarts.length ? self.lineStarts[d.line + 1] - 1 : self.value.length;
      var from = Math.max(self.lineStarts[d.line], Math.min(d.from, lineEnd));
      var to = Math.max(from, Math.min(d.to, lineEnd));
      var a = self.colOf(from);
      var b = Math.max(a + 1, self.colOf(to));
      var cls = d.severity === 'error' ? 'err' : d.severity === 'warning' ? 'warn' : 'info';
      html += '<div class="ed-squig ' + cls + '" style="top:' + (PAD_Y + (d.line + 1) * lh - 4) + 'px;left:' + (PAD_X + a * cw) + 'px;width:' + ((b - a) * cw) + 'px"></div>';
    });
    this.marks.innerHTML = html;
  };

  Editor.prototype.setDiagnostics = function (list) {
    this.diags = list || [];
    this.renderGutter();
    this.layoutMarks();
  };

  /* active = {line, from, to, multi, done} or null */
  Editor.prototype.setActive = function (active, reveal) {
    var prev = this.active;
    this.active = active;
    if (!prev || !active || prev.line !== active.line || prev.from !== active.from || prev.done !== active.done) {
      this.renderGutter();
      this.layoutMarks();
    }
    if (active && reveal) { this.reveal(active.line); }
  };

  Editor.prototype.reveal = function (line, center) {
    var lh = this.lineH;
    var top = PAD_Y + line * lh;
    var view = this.scroll.clientHeight;
    var st = this.scroll.scrollTop;
    if (center || top < st + lh || top + lh * 2 > st + view) {
      this.scroll.scrollTop = Math.max(0, top - view / 2 + lh / 2);
    }
  };

  Editor.prototype.ensureCaretVisible = function () {
    var pos = this.ta.selectionEnd;
    var line = this.lineOf(pos);
    var col = this.colOf(pos);
    var lh = this.lineH;
    var top = PAD_Y + line * lh;
    var left = PAD_X + col * this.charW;
    var s = this.scroll;
    if (top < s.scrollTop) { s.scrollTop = top - 4; }
    else if (top + lh > s.scrollTop + s.clientHeight) { s.scrollTop = top + lh - s.clientHeight + 8; }
    if (left < s.scrollLeft + 30) { s.scrollLeft = Math.max(0, left - 60); }
    else if (left > s.scrollLeft + s.clientWidth - 30) { s.scrollLeft = left - s.clientWidth + 80; }
  };

  Editor.prototype.onCaret = function () {
    var pos = this.ta.selectionStart;
    var line = this.lineOf(pos);
    if (line !== this.caretLine || !this.caretShown) {
      this.caretLine = line;
      this.caretShown = true;
      this.layoutMarks();
    }
    if (this.opts.onCaret) { this.opts.onCaret(pos, line); }
  };

  Editor.prototype.selectRange = function (from, to, focus) {
    if (focus !== false) { this.ta.focus({ preventScroll: true }); }
    this.ta.setSelectionRange(from, to);
    this.reveal(this.lineOf(from), true);
    this.onCaret();
  };

  Editor.prototype.focus = function () { this.ta.focus({ preventScroll: true }); };

  /* Replace text keeping the browser undo history when possible. */
  Editor.prototype.replaceRange = function (from, to, text) {
    var ta = this.ta;
    var done = false;
    var coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
    if (!coarse) {
      var active = document.activeElement;
      ta.focus({ preventScroll: true });
      ta.setSelectionRange(from, to);
      try { done = document.execCommand('insertText', false, text); } catch (e) { done = false; }
      if (done && ta.value.slice(from, from + text.length) !== text) { done = false; }
      if (active && active !== ta && active.focus) { try { active.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    }
    if (!done) {
      ta.setRangeText(text, from, to, 'end');
      this.onInput();
    }
  };

  Editor.prototype.insertAtCaret = function (text) {
    var ta = this.ta;
    var a = ta.selectionStart;
    var b = ta.selectionEnd;
    ta.focus({ preventScroll: true });
    var ok = false;
    try { ok = document.execCommand('insertText', false, text); } catch (e) { ok = false; }
    if (!ok) {
      ta.setRangeText(text, a, b, 'end');
      this.onInput();
    }
  };

  Editor.prototype.onKey = function (e) {
    var ta = this.ta;
    if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (e.shiftKey) { return; }
      e.preventDefault();
      this.insertAtCaret('  ');
      return;
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === '/' || e.code === 'Slash')) {
      e.preventDefault();
      this.toggleComment();
      return;
    }
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
      var pos = ta.selectionStart;
      var line = this.lineOf(pos);
      var indent = /^[ \t]*/.exec(this.lineText(line))[0];
      if (indent) {
        e.preventDefault();
        this.insertAtCaret('\n' + indent);
      }
    }
  };

  Editor.prototype.toggleComment = function () {
    var ta = this.ta;
    var a = this.lineOf(ta.selectionStart);
    var b = this.lineOf(Math.max(ta.selectionStart, ta.selectionEnd - (ta.selectionEnd > ta.selectionStart ? 1 : 0)));
    var lines = [];
    for (var i = a; i <= b; i++) { lines.push(this.lineText(i)); }
    var allCommented = lines.every(function (l) { return /^\s*#/.test(l) || !l.trim(); });
    var out = lines.map(function (l) {
      if (!l.trim()) { return l; }
      return allCommented ? l.replace(/^(\s*)# ?/, '$1') : '# ' + l;
    }).join('\n');
    var from = this.lineStarts[a];
    var to = b + 1 < this.lineStarts.length ? this.lineStarts[b + 1] - 1 : this.value.length;
    this.replaceRange(from, to, out);
    ta.setSelectionRange(from, from + out.length);
  };

  Editor.highlightLine = highlightLine;
  TMS.Editor = Editor;
})();
