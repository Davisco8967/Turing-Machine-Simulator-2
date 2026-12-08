/* Transition table: one row per state, one column per symbol read (one per
   combination of symbols with more tapes). Each cell says what the machine
   does: new state · symbol written · move. Empty cells can be filled with a
   click; filled ones can be changed. */
(function () {
  'use strict';
  var TMS = window.TMS = window.TMS || {};
  var T = TMS.T || function (s) { return s; };
  var U = TMS.util;
  var E = TMS.engine;

  function sym(s) { return E.showSymbol(s); }
  function moveChar(m) { return m < 0 ? '<' : m > 0 ? '>' : '-'; }
  function key(read) { return read.join('\u0000'); }

  function TableView(host, app) {
    this.host = host;
    this.app = app;
    this.program = null;
    this.run = null;
    this.rows = new Map();
    this.cols = new Map();
    this.cells = new Map();
    var self = this;
    host.addEventListener('click', function (e) {
      var td = e.target.closest('td');
      if (!td || !self.program) { return; }
      self.openCell(td);
    });
  }

  TableView.prototype.setProgram = function (p) {
    this.program = p;
    var self = this;
    var k = p.tapes;
    var columns = [];
    var seen = new Set();
    function addCol(read) {
      var kk = key(read);
      if (!seen.has(kk)) { seen.add(kk); columns.push(read); }
    }
    if (k === 1) {
      p.symbols.forEach(function (s) { addCol([s]); });
      addCol([' ']);
    } else {
      p.active.forEach(function (ri) { addCol(p.rules[ri].read); });
      var blanks = [];
      for (var t = 0; t < k; t++) { blanks.push(' '); }
      addCol(blanks);
      columns.sort(function (a, b) {
        var ka = a.map(function (s) { return s === ' ' ? '￿' : s; }).join('');
        var kb = b.map(function (s) { return s === ' ' ? '￿' : s; }).join('');
        return ka < kb ? -1 : ka > kb ? 1 : 0;
      });
    }
    this.columns = columns;
    var byCell = new Map();
    p.active.forEach(function (ri) {
      var r = p.rules[ri];
      byCell.set(r.state + '\u0001' + key(r.read), ri);
    });

    var table = U.el('table.tm-table');
    var head = U.el('tr', null, [U.el('th.corner', { text: k === 1 ? T('stato \\ letto') : T('letto →') })]);
    this.cols = new Map();
    columns.forEach(function (read) {
      var blank = read.every(function (s) { return s === ' '; });
      var th = U.el('th' + (blank ? '.blank' : ''), { text: read.map(sym).join(' '), title: blank ? T('Cella vuota') : null });
      self.cols.set(key(read), th);
      head.appendChild(th);
    });
    table.appendChild(U.el('thead', null, [head]));
    var body = U.el('tbody');
    this.rows = new Map();
    this.cells = new Map();
    p.states.forEach(function (s) {
      var tr = U.el('tr', null, [U.el('th', { text: E.showState(s), title: s === E.INITIAL_STATE ? T('Stato iniziale') : null })]);
      columns.forEach(function (read) {
        var ck = s + '\u0001' + key(read);
        var ri = byCell.get(ck);
        var td;
        if (ri == null) {
          td = U.el('td.empty', { title: T('Nessuna regola: qui la macchina si ferma. Clicca per aggiungerne una.') });
        } else {
          var r = p.rules[ri];
          var src = p.sourceRules[r.source];
          var cls = src && src.rules.length > 1;
          td = U.el('td' + (cls ? '.class-rule' : ''), { title: T('Riga ') + (r.line + 1) + (cls ? T(' · regola scritta con una classe') : '') }, [
            U.el('span.n', { text: E.showState(r.next) }),
            U.el('span.c', { text: ' · ' }),
            U.el('span.w', { text: r.write.map(sym).join(' ') }),
            U.el('span.c', { text: ' · ' }),
            U.el('span.m', { text: r.move.map(moveChar).join(' ') })
          ]);
          td.dataset.rule = ri;
        }
        td.dataset.state = s;
        td.dataset.read = key(read);
        self.cells.set(ck, td);
        tr.appendChild(td);
      });
      self.rows.set(s, tr);
      body.appendChild(tr);
    });
    table.appendChild(body);
    this.host.innerHTML = '';
    this.host.appendChild(table);
    this.host.appendChild(U.el('div.table-legend', null, [
      U.el('span', null, [T('In ogni casella: '), U.el('b', { text: T('nuovo stato · scrivo · movimento') })]),
      U.el('span', { text: T('Casella vuota: la macchina si ferma') }),
      p.sourceRules.some(function (sr) { return sr.rules.length > 1; }) ? U.el('span', null, [U.el('b', { text: '*' }), T(' regola scritta con una classe')]) : null
    ]));
    this.applyRun(false);
  };

  /* run = { current, last, next, read: [symbols under the heads], halted } */
  TableView.prototype.setRun = function (run, follow) {
    this.run = run;
    this.applyRun(follow);
  };

  TableView.prototype.applyRun = function (follow) {
    if (!this.program) { return; }
    var run = this.run;
    this.host.querySelectorAll('.current, .last, .cur-sym').forEach(function (n) { n.classList.remove('current', 'last', 'cur-sym'); });
    if (!run) { return; }
    var row = this.rows.get(run.current);
    if (row) { row.classList.add('current'); }
    var focus = null;
    if (run.read) {
      var col = this.cols.get(key(run.read));
      if (col) { col.classList.add('cur-sym'); }
      var cell = this.cells.get(run.current + '\u0001' + key(run.read));
      if (cell) { cell.classList.add('current'); focus = cell; }
    }
    if (run.last != null && run.last >= 0) {
      var r = this.program.rules[run.last];
      var lc = r && this.cells.get(r.state + '\u0001' + key(r.read));
      if (lc && lc !== focus) { lc.classList.add('last'); }
    }
    if (follow && focus && this.host.offsetParent) {
      var hb = this.host.getBoundingClientRect();
      var cb = focus.getBoundingClientRect();
      if (cb.left < hb.left + 80 || cb.right > hb.right - 10 || cb.top < hb.top + 50 || cb.bottom > hb.bottom - 10) {
        focus.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    }
  };

  TableView.prototype.openCell = function (td) {
    var p = this.program;
    var app = this.app;
    var rect = td.getBoundingClientRect();
    var at = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    if (td.dataset.rule != null) {
      var ri = Number(td.dataset.rule);
      var r = p.rules[ri];
      var src = p.sourceRules[r.source];
      if (src && src.rules.length > 1) {
        app.gotoRule(ri);
        U.toast(T('Regola scritta con una classe: modificala nel codice (riga ') + (r.line + 1) + ')', 'info');
        return;
      }
      U.openPopover(at, TMS.ruleForm({
        program: p, tapes: p.tapes, from: r.state, to: r.next, rule: r, caseSensitive: p.caseSensitive,
        onSubmit: function (rule) { return app.updateRule(ri, rule); },
        onDelete: function () { app.deleteRule(ri); }
      }));
      return;
    }
    var read = td.dataset.read.split('\u0000');
    var state = td.dataset.state;
    U.openPopover(at, TMS.ruleForm({
      program: p, tapes: p.tapes, from: state, toDefault: state, caseSensitive: p.caseSensitive,
      preset: { read: read, write: read.slice(), move: read.map(function () { return 1; }) },
      onSubmit: function (rule) { return app.addRule(rule); }
    }));
  };

  TMS.TableView = TableView;
})();
