/* TMS2 main controller: documents and storage, compiling, the run (play,
   step, seek), the narration, the views, exercises and tests, dialogs,
   sharing, LIM mode and keyboard shortcuts. */
(function () {
  'use strict';
  var TMS = window.TMS;
  var T = TMS.T || function (s) { return s; };
  var U = TMS.util;
  var E = TMS.engine;
  var $ = U.$;

  /* Delay between steps for speed 0..10, like the school simulator; 11 is Max. */
  var SPEEDS = [1500, 1350, 1200, 1050, 900, 750, 600, 450, 300, 150, 40];
  var MAX_SPEED = 11;
  var DEFAULTS = { theme: null, speed: 5, caseSensitive: false, maxSteps: 1000000, verifyMaxSteps: 100000, codeSize: 14, sideWidth: 0, stageHeight: 0, view: 'diagram', reduceMotion: false };

  var store = U.load();
  var settings = Object.assign({}, DEFAULTS, store.settings || {});
  var programs = Array.isArray(store.programs) ? store.programs.filter(function (p) { return p && typeof p.code === 'string'; }) : [];
  var exState = store.exercises && typeof store.exercises === 'object' ? store.exercises : {};
  var lastRef = store.current || null;

  var appEl = $('app');
  var stageEl = $('stage');
  var mobileQuery = window.matchMedia ? matchMedia('(max-width: 820px)') : { matches: false };

  var doc = null;
  var program = null;
  var run = null;
  var step = 0;
  var playing = false;
  var timer = null;
  var results = null;
  var lineRuleCount = new Map();
  var caret = { pos: 0, line: 0 };
  var editor;
  var tapeView;
  var diagram;
  var table;
  var trace;

  /* ================= storage ================= */

  var persist = U.debounce(function () {
    var ok = U.save({ settings: settings, programs: programs, exercises: exState, current: doc ? { kind: doc.kind, id: doc.id } : null });
    var dot = $('saveDot');
    dot.classList.toggle('dirty', !ok);
    dot.title = ok ? T('Salvato nel browser') : T('Non è stato possibile salvare nel browser');
  }, 350);
  function touch() {
    $('saveDot').classList.add('dirty');
    persist();
  }

  function norm(s) { return settings.caseSensitive ? s : s.toUpperCase(); }
  function isMobile() { return mobileQuery.matches; }
  function docName() { return doc ? (doc.kind === 'exercise' ? doc.ex.title : doc.rec.name) : ''; }
  function docTests() {
    if (!doc) { return []; }
    if (doc.kind === 'exercise') { return doc.ex.tests; }
    if (!Array.isArray(doc.rec.tests)) { doc.rec.tests = []; }
    return doc.rec.tests;
  }
  function starterCode(ex) { return '# ' + ex.title + '\n\n'; }
  function uniqueName(base) {
    var names = new Set(programs.map(function (p) { return p.name; }));
    if (!names.has(base)) { return base; }
    for (var i = 2; ; i++) { if (!names.has(base + ' ' + i)) { return base + ' ' + i; } }
  }
  function newRecord(name, code, inputs, extra) {
    return Object.assign({ id: U.uid(), name: uniqueName(name), code: code || '', inputs: inputs && inputs.length ? inputs.slice() : [''], tests: [], layout: {}, updated: Date.now() }, extra || {});
  }

  /* ================= documents ================= */

  function openProgram(rec) {
    pause();
    doc = { kind: 'program', id: rec.id, rec: rec };
    loadDoc();
  }

  function openExercise(id) {
    var ex = TMS.exercises.byId(id);
    if (!ex) { return false; }
    pause();
    var rec = exState[id];
    if (!rec || typeof rec.code !== 'string') {
      rec = exState[id] = { code: starterCode(ex), inputs: [ex.examples[0].input], layout: {}, solved: !!(rec && rec.solved), updated: Date.now() };
    }
    doc = { kind: 'exercise', id: id, rec: rec, ex: ex };
    loadDoc();
    return true;
  }

  function loadDoc() {
    results = null;
    if (!Array.isArray(doc.rec.inputs) || !doc.rec.inputs.length) { doc.rec.inputs = ['']; }
    if (!doc.rec.layout || typeof doc.rec.layout !== 'object') { doc.rec.layout = {}; }
    $('fileName').textContent = docName();
    $('limTitle').textContent = docName();
    document.title = docName() + ' · TMS2';
    editor.setValue(doc.rec.code || '');
    diagram.fitted = false;
    appEl.dataset.side = 'code';
    if (isMobile() && appEl.dataset.mtab === 'tests') { appEl.dataset.mtab = 'code'; }
    compile();
    renderExerciseCard();
    renderTests();
    $('exercisesBtn').classList.toggle('active', doc.kind === 'exercise');
    touch();
  }

  function setCode(text) {
    editor.setValue(text);
    onCode(text);
    compileSoon.flush();
  }

  function onCode(value) {
    if (!doc) { return; }
    doc.rec.code = value;
    doc.rec.updated = Date.now();
    touch();
    pause();
    compileSoon();
  }

  /* ================= compile ================= */

  function compile() {
    program = E.compile(doc.rec.code || '', { caseSensitive: settings.caseSensitive });
    lineRuleCount = new Map();
    program.sourceRules.forEach(function (sr) { lineRuleCount.set(sr.line, (lineRuleCount.get(sr.line) || 0) + 1); });
    editor.setDiagnostics(program.errors.concat(program.warnings));
    var k = program.tapes;
    while (doc.rec.inputs.length < k) { doc.rec.inputs.push(''); }
    renderTapeInputs(k);
    appEl.classList.toggle('multi', k > 1);
    appEl.classList.toggle('many', k >= 4);
    tapeView.setTapes(k);
    diagram.setProgram(program, doc.rec.layout);
    table.setProgram(program);
    renderProblems();
    updateAssist();
    reset();
    results = null;
    verifySoon();
    renderTests();
  }
  var compileSoon = U.debounce(compile, 140);

  function renderProblems() {
    var b = $('problemsBtn');
    var errs = program.errors;
    var warns = program.warnings.filter(function (w) { return w.severity === 'warning'; });
    b.innerHTML = '';
    b.className = 'problems' + (errs.length ? ' err' : warns.length ? ' warn' : ' ok');
    if (errs.length) {
      U.append(b, [U.icon('alert'), U.el('b', { text: U.plural(errs.length, 'errore', 'errori') }), U.el('span.sep', { text: '·' }), U.el('span', { text: T('riga ') + (errs[0].line + 1) + ': ' + errs[0].title, style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0' })]);
      b.title = T('Vai al primo errore');
    } else if (warns.length) {
      U.append(b, [U.icon('alert'), U.plural(warns.length, 'avviso', 'avvisi'), U.el('span.sep', { text: '·' }), U.el('span', { text: warns[0].title, style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0' })]);
      b.title = T('Vai al primo avviso');
    } else {
      U.append(b, [U.icon('check'), T('Nessun errore')]);
      b.title = '';
    }
    var stats = U.plural(program.active.length, 'regola', 'regole') + ' · ' + U.plural(program.states.length, 'stato', 'stati');
    if (program.tapes > 1) { stats += ' · ' + program.tapes + T(' nastri'); }
    b.appendChild(U.el('span.stats', { text: stats }));
  }

  function gotoProblem() {
    var d = program.errors[0] || program.warnings.find(function (w) { return w.severity === 'warning' && w.line >= 0; });
    if (!d || d.line < 0) { return; }
    if (isMobile()) { setMtab('code'); }
    editor.selectRange(d.from, Math.max(d.from, d.to));
  }

  /* ---------- assistant line under the editor ---------- */

  function symWord(s) { return s === ' ' ? T('una cella vuota') : '«' + s + '»'; }
  function moveWord(m) { return m < 0 ? T('va a sinistra') : m > 0 ? T('va a destra') : T('resta ferma'); }

  function explainRule(r) {
    if (r.read.length === 1) {
      var rd = r.read[0];
      var wr = r.write[0];
      var act;
      if (wr === rd) { act = rd === ' ' ? T('non scrive nulla') : T('lascia ') + symWord(wr); }
      else if (wr === ' ') { act = T('cancella la cella'); }
      else { act = T('scrive ') + symWord(wr); }
      return T('Nello stato <b>') + U.esc(E.showState(r.state)) + T('</b>, se legge ') + U.esc(symWord(rd)) + ': ' + U.esc(act) + ', ' + moveWord(r.move[0]) + T(' e passa allo stato <b>') + U.esc(E.showState(r.next)) + '</b>.';
    }
    return T('Nello stato <b>') + U.esc(E.showState(r.state)) + T('</b>, se legge ') + r.read.map(function (s, t) { return U.esc(symWord(s)) + T(' sul nastro ') + (t + 1); }).join(', ') +
      T(': scrive ') + r.write.map(function (s) { return U.esc(E.showSymbol(s)); }).join(', ') + T(', muove le testine (') + r.move.map(function (m) { return m < 0 ? '&lt;' : m > 0 ? '&gt;' : '-'; }).join(', ') + T(') e passa allo stato <b>') + U.esc(E.showState(r.next)) + '</b>.';
  }

  function updateAssist() {
    var a = $('assist');
    if (!program) { return; }
    var line = caret.line;
    var pos = caret.pos;
    var diag = program.errors.find(function (d) { return d.line === line; }) ||
      program.warnings.find(function (d) { return d.line === line && d.severity === 'warning'; });
    a.innerHTML = '';
    if (diag) {
      a.className = 'assist ' + (diag.severity === 'error' ? 'err' : 'warn');
      U.append(a, [U.icon('alert'), U.el('div', null, [U.el('b', { text: diag.title }), diag.hint ? U.el('span.hint', { text: diag.hint }) : null])]);
      return;
    }
    var onLine = program.sourceRules.filter(function (sr) { return sr.ok && sr.line === line; });
    var src = onLine.find(function (sr) { return pos >= sr.from && pos <= sr.to; }) || onLine[0];
    if (src) {
      var r = program.rules[src.rules[0]];
      var info = program.warnings.find(function (d) { return d.line === line && d.severity === 'info'; });
      var html = explainRule(r);
      var more = '';
      if (src.rules.length > 1) { more = T('Con le classi questa quintupla vale per ') + src.rules.length + T(' combinazioni: questa è la prima.'); }
      a.className = 'assist';
      U.append(a, [U.icon('info'), U.el('div', null, [U.el('span', { html: html }), more ? U.el('span.hint', { text: more }) : null, info ? U.el('span.hint', { text: info.title }) : null])]);
      return;
    }
    var global = program.warnings.find(function (d) { return d.line < 0 && d.severity === 'warning'; });
    if (global && program.sourceRules.length) {
      a.className = 'assist warn';
      U.append(a, [U.icon('alert'), U.el('div', null, [U.el('b', { text: global.title }), global.hint ? U.el('span.hint', { text: global.hint }) : null])]);
      return;
    }
    a.className = 'assist';
  }

  /* ================= tape inputs ================= */

  var resetSoon = U.debounce(function () { reset(); verifySoon(); }, 120);

  function renderTapeInputs(k) {
    var host = $('tapeInputs');
    if (Number(host.dataset.k) === k && host.dataset.doc === doc.id + doc.kind) {
      host.querySelectorAll('input').forEach(function (inp, t) {
        if (document.activeElement !== inp && inp.value !== (doc.rec.inputs[t] || '')) { inp.value = doc.rec.inputs[t] || ''; }
        inp.parentNode.querySelector('.clear').hidden = !inp.value;
      });
      return;
    }
    host.dataset.k = k;
    host.dataset.doc = doc.id + doc.kind;
    host.innerHTML = '';
    for (var t = 0; t < k; t++) {
      host.appendChild(tapeInput(t, k));
    }
  }

  function tapeInput(t, k) {
    var inp = U.el('input', {
      type: 'text', spellcheck: 'false', autocomplete: 'off', autocapitalize: settings.caseSensitive ? 'off' : 'characters',
      placeholder: k > 1 ? (t === 0 ? T('Ingresso') : T('Vuoto')) : T('Nastro vuoto: scrivi l\'ingresso'),
      'aria-label': T('Nastro ') + (t + 1) + T(': contenuto iniziale')
    });
    inp.value = doc.rec.inputs[t] || '';
    var clear = U.button('', { cls: 'icon-btn sm clear', icon: 'x', title: T('Svuota il nastro') });
    clear.hidden = !inp.value;
    function changed() {
      doc.rec.inputs[t] = inp.value;
      doc.rec.updated = Date.now();
      clear.hidden = !inp.value;
      touch();
      pause();
      resetSoon();
    }
    inp.addEventListener('input', changed);
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); inp.blur(); restart(); }
    });
    clear.addEventListener('click', function () { inp.value = ''; changed(); inp.focus(); });
    return U.el('label.tape-input', null, [
      U.el('span.lbl', null, [U.icon('tape'), U.el('span', { text: k > 1 ? 'N' + (t + 1) : T('Nastro') })]),
      inp,
      clear
    ]);
  }

  /* ================= the run ================= */

  function reset() {
    pause();
    run = null;
    step = 0;
    if (program && program.ok) {
      try { run = new E.Run(program, doc.rec.inputs, { limit: settings.maxSteps }); } catch (e) { run = null; }
    }
    trace.setRun(run);
    show(0, {});
  }

  function snapshotWithoutRun() {
    var k = program ? program.tapes : 1;
    var tapes = [];
    for (var t = 0; t < k; t++) { tapes.push(new E.Tape(E.normalizeTapeText(doc.rec.inputs[t] || '', settings.caseSensitive))); }
    return { tapes: tapes, heads: new Int32Array(k), state: E.INITIAL_STATE };
  }

  /* opts: animate, duration, follow */
  function show(s, opts) {
    opts = opts || {};
    if (!run) {
      step = 0;
      tapeView.show(snapshotWithoutRun(), { follow: true });
      updateRunUI(opts);
      return;
    }
    var from = run.view.steps;
    s = run.seek(s);
    step = s;
    var v = run.view;
    var written = null;
    if (opts.animate && s === from + 1) {
      var r = run.ruleAt(s - 1);
      var rt = run.rt;
      var k = rt.k;
      written = [];
      for (var t = 0; t < k; t++) {
        written.push(rt.read[r * k + t] !== rt.write[r * k + t] ? v.heads[t] - rt.move[r * k + t] : null);
      }
    }
    tapeView.show({ tapes: v.tapes, heads: v.heads, state: v.stateName() }, {
      animate: !!opts.animate && Math.abs(s - from) === 1 && !reducedMotion(),
      duration: opts.duration,
      written: written,
      follow: true
    });
    updateRunUI(opts);
  }

  function reducedMotion() {
    return settings.reduceMotion || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function updateRunUI(opts) {
    var end = !!run && run.isEnd(step);
    var atLimit = !!run && !run.halted && step >= run.length;
    stageEl.classList.toggle('halted', end);
    var tl = $('timeline');
    tl.max = run ? Math.max(1, run.length) : 1;
    tl.value = step;
    tl.disabled = !run || run.length === 0;
    tl.style.setProperty('--fill', (run && run.length ? step / run.length * 100 : 0) + '%');
    var label = $('stepLabel');
    label.innerHTML = '';
    if (run) {
      U.append(label, [U.el('b', { text: U.fmt(step) }), ' / ' + U.fmt(run.length) + (run.halted ? '' : '+') + T(' passi')]);
    } else {
      label.textContent = T('0 passi');
    }
    $('ctlFirst').disabled = !run || step === 0;
    $('ctlPrev').disabled = !run || step === 0;
    $('ctlNext').disabled = !run || end || atLimit;
    $('ctlLast').disabled = !run || step >= run.length;
    $('ctlPlay').disabled = !run;
    narrate();
    renderMeta();
    highlight(!!opts.follow);
  }

  function chipSym(ch, cls) {
    if (ch === ' ') { return U.el('span.chip.' + (cls || 'chip-sym') + '.blank', { text: T('vuota') }); }
    return U.el('span.chip.' + (cls || 'chip-sym'), { text: ch });
  }
  function chipState(s) { return U.el('span.chip.chip-state', { text: E.showState(s) }); }
  function chipMove(m, short) {
    var icon = m < 0 ? 'left' : m > 0 ? 'right' : 'minus';
    return U.el('span.chip.chip-move', { title: m < 0 ? T('sinistra') : m > 0 ? T('destra') : T('ferma') }, [U.icon(icon), short ? null : (m < 0 ? T('sinistra') : m > 0 ? T('destra') : T('ferma'))]);
  }

  function narrate() {
    var n = $('narration');
    n.className = 'narration';
    n.innerHTML = '';
    if (program && !program.ok) {
      n.classList.add('stale');
      U.append(n, [U.icon('alert'), T('Correggi ') + (program.errors.length === 1 ? T('l\'errore') : T('gli errori')) + T(' nelle quintuple per eseguire la macchina.')]);
      return;
    }
    if (!run) { return; }
    var v = run.view;
    if (run.isEnd(step)) {
      n.classList.add('halt');
      var out = v.tapes[0].output().text;
      U.append(n, [
        U.icon('flag', 'halt-icon'),
        U.el('b', { text: T('Fine della computazione') }),
        U.el('span', { text: step === 0 ? T('subito, nello stato') : T('dopo ') + U.plural(step, 'passo', 'passi') + T(', nello stato') }),
        chipState(v.stateName()),
        U.el('span.arrow', { text: '·' }),
        U.el('span', { text: T('risultato') }),
        out ? U.el('span.chip.chip-out' + (out.length > 40 ? '.long' : ''), { text: out, title: out }) : U.el('span.chip.chip-sym.blank', { text: T('nastro vuoto') })
      ]);
      return;
    }
    if (step >= run.length) {
      n.classList.add('limit');
      U.append(n, [U.icon('alert'), T('Dopo ') + U.plural(run.length, 'passo', 'passi') + T(' la macchina non si è ancora fermata.'), U.el('button.link-btn', { type: 'button', text: T('Continua'), onclick: function () { continueRun(true); } })]);
      return;
    }
    var r = program.rules[run.ruleAt(step)];
    var k = run.rt.k;
    var parts = [U.el('span.step-no', { text: T('Passo ') + U.fmt(step + 1) }), chipState(r.state), U.el('span', { text: 'legge' })];
    var t;
    for (t = 0; t < k; t++) { parts.push(chipSym(v.symbolAt(t, v.heads[t]))); }
    parts.push(U.el('span.arrow', { text: '→' }));
    if (k === 1) {
      var rd = v.symbolAt(0, v.heads[0]);
      if (r.write[0] === rd) { parts.push(U.el('span', { text: rd === ' ' ? T('la lascia vuota') : 'lascia' })); if (rd !== ' ') { parts.push(chipSym(rd, 'chip-write')); } }
      else if (r.write[0] === ' ') { parts.push(U.el('span', { text: 'cancella' })); }
      else { parts.push(U.el('span', { text: 'scrive' })); parts.push(chipSym(r.write[0], 'chip-write')); }
    } else {
      parts.push(U.el('span', { text: 'scrive' }));
      for (t = 0; t < k; t++) { parts.push(chipSym(r.write[t], 'chip-write')); }
    }
    for (t = 0; t < k; t++) { parts.push(chipMove(r.move[t], k > 1)); }
    parts.push(U.el('span.arrow', { text: '→' }));
    parts.push(chipState(r.next));
    U.append(n, parts);
  }

  function renderMeta() {
    var host = $('stageMeta');
    host.innerHTML = '';
    function meta(label, value, title) {
      host.appendChild(U.el('span.meta', { title: title || null }, [label, U.el('b', { text: value })]));
    }
    var steps = run ? step : 0;
    meta(T('Passi'), U.fmt(steps));
    var heads = run ? Array.from(run.view.heads) : [0];
    meta(heads.length > 1 ? T('Testine') : T('Cella'), heads.join(' · '), T('Posizione della testina: la cella 0 è il primo carattere dell\'ingresso'));
  }

  function highlight(follow) {
    if (!run) {
      editor.setActive(null);
      diagram.setRun(run ? null : { current: E.INITIAL_STATE, last: -1, next: -1, halted: false }, false);
      table.setRun(null);
      trace.setStep(0);
      return;
    }
    var end = run.isEnd(step);
    var next = step < run.length ? run.ruleAt(step) : -1;
    var last = step > 0 ? run.ruleAt(step - 1) : -1;
    var ri = next >= 0 ? next : last;
    if (ri >= 0) {
      var r = program.rules[ri];
      var src = program.sourceRules[r.source];
      var typing = document.activeElement === editor.ta;
      editor.setActive({ line: r.line, from: src.from, to: src.to, multi: (lineRuleCount.get(r.line) || 0) > 1 || src.rules.length > 1, done: next < 0 }, follow && !typing);
    } else {
      editor.setActive(null);
    }
    var v = run.view;
    var reads = [];
    for (var t = 0; t < run.rt.k; t++) { reads.push(v.symbolAt(t, v.heads[t])); }
    var info = { current: v.stateName(), last: last, next: next, read: reads, halted: end };
    diagram.setRun(info, follow && playing);
    table.setRun(info, follow);
    trace.setStep(step);
  }

  /* ---------- transport ---------- */

  function ensureRun() {
    if (run) { return true; }
    if (program && !program.ok) {
      U.toast(T('Prima correggi gli errori nelle quintuple'), 'err');
      gotoProblem();
    }
    return false;
  }

  function setPlaying(on) {
    playing = on;
    var b = $('ctlPlay');
    b.classList.toggle('playing', on);
    U.setIcon(b.querySelector('.ic'), on ? 'pause' : 'play');
    b.title = on ? T('Pausa (Spazio)') : T('Avvia (Spazio)');
  }

  function pause() {
    if (timer) { clearTimeout(timer); timer = null; }
    if (playing) { setPlaying(false); }
  }

  function play() {
    if (!ensureRun()) { return; }
    if (run.isEnd(step)) { show(0, {}); }
    else if (step >= run.length) { continueRun(true); return; }
    setPlaying(true);
    if (settings.speed >= MAX_SPEED) { goEnd(); pause(); return; }
    timer = setTimeout(tick, step === 0 ? 260 : 60);
  }

  function tick() {
    timer = null;
    if (!playing || !run) { return; }
    if (step >= run.length) { pause(); return; }
    if (settings.speed >= MAX_SPEED) { goEnd(); pause(); return; }
    var delay = SPEEDS[settings.speed];
    show(step + 1, { animate: true, duration: Math.min(delay * 0.85, 300), follow: true });
    if (step >= run.length) { pause(); updateRunUI({ follow: true }); return; }
    timer = setTimeout(tick, delay);
  }

  function toggle() { if (playing) { pause(); } else { play(); } }

  function restart() {
    compileSoon.flush();
    resetSoon.flush();
    if (!ensureRun()) { return; }
    show(0, {});
    play();
  }

  function stepBy(d) {
    if (!ensureRun()) { return; }
    var target = step + d;
    if (target < 0 || target > run.length) { return; }
    show(target, { animate: true, duration: 220, follow: true });
  }

  function goEnd() {
    if (!ensureRun()) { return; }
    show(run.length, { follow: true });
  }

  function continueRun(andPlay) {
    if (!run || run.halted) { return; }
    run.extend(settings.maxSteps);
    trace.setRun(run);
    if (andPlay) {
      setPlaying(true);
      if (settings.speed >= MAX_SPEED) { goEnd(); pause(); return; }
      timer = setTimeout(tick, 60);
    } else {
      updateRunUI({});
    }
  }

  /* ================= exercise card & tests ================= */

  function renderExerciseCard() {
    var card = $('exerciseCard');
    card.innerHTML = '';
    if (!doc || doc.kind !== 'exercise') { card.hidden = true; return; }
    var ex = doc.ex;
    card.hidden = false;
    card.classList.toggle('solved', !!doc.rec.solved);
    var dots = U.el('span.ex-level', { title: T('Livello ') + ex.level + T(' di 3') });
    for (var i = 1; i <= 3; i++) { dots.appendChild(U.el('i' + (i <= ex.level ? '.on' : ''))); }
    var top = U.el('div.ex-top', null, [
      U.el('span.ex-kicker', { text: T('Esercizio · ') + TMS.exercises.levels[ex.level] }),
      dots,
      doc.rec.solved ? U.el('span.ex-solved', null, [U.icon('check'), T('Risolto')]) : null,
      U.button('', { cls: 'icon-btn sm ex-collapse', icon: 'chevron', title: T('Riduci o espandi'), onclick: function () { card.classList.toggle('collapsed'); } })
    ]);
    var examples = U.el('div.ex-examples');
    ex.examples.forEach(function (e) {
      var inEl = U.el('span.in', { text: e.input || T('nastro vuoto'), title: T('Prova questo nastro'), style: 'cursor:pointer' + (e.input ? '' : ';font-family:var(--font-ui);font-style:italic;color:var(--muted)') });
      inEl.addEventListener('click', function () { loadTest(e); });
      U.append(examples, [inEl, U.el('span.arr', { text: '→' }), U.el('span.out', { text: e.expected || T('nastro vuoto') })]);
    });
    var hint = U.el('div.ex-hint', { hidden: true }, [U.el('b', { text: T('Suggerimento. ') }), ex.hint]);
    var actions = U.el('div.ex-actions', null, [
      U.button(T('Verifica'), { cls: 'pill-btn primary', icon: 'tests', onclick: function () { verify(true); } }),
      U.button(T('Suggerimento'), { icon: 'bulb', onclick: function () { hint.hidden = !hint.hidden; } }),
      U.button(T('Altri esercizi'), { icon: 'target', onclick: openExercises })
    ]);
    card.appendChild(top);
    card.appendChild(U.el('div.ex-body', null, [
      U.el('h2.ex-title', { text: ex.title }),
      U.el('div.ex-text', { html: ex.text }),
      examples,
      actions,
      hint
    ]));
  }

  function loadTest(t) {
    var k = program ? program.tapes : 1;
    doc.rec.inputs[0] = t.input;
    for (var i = 1; i < k; i++) { doc.rec.inputs[i] = doc.rec.inputs[i] || ''; }
    touch();
    renderTapeInputs(k);
    reset();
  }

  var verifySoon = U.debounce(function () {
    if (!doc || !program) { return; }
    if (docTests().length) { verify(false); }
  }, 450);

  function verify(explicit) {
    var tests = docTests();
    if (explicit) {
      compileSoon.flush();
      appEl.dataset.side = 'tests';
      if (isMobile()) { appEl.dataset.mtab = 'tests'; }
    }
    if (!program.ok) {
      results = null;
      if (explicit) { U.toast(T('Prima correggi gli errori nelle quintuple'), 'err'); }
      renderTests();
      return;
    }
    results = tests.map(function (t) { return E.check(program, { input: t.input, expected: t.expected }, settings.verifyMaxSteps); });
    var passed = results.filter(function (r) { return r.pass; }).length;
    var all = tests.length > 0 && passed === tests.length;
    if (doc.kind === 'exercise' && all && !doc.rec.solved) {
      doc.rec.solved = true;
      touch();
      U.celebrate();
      U.toast(T('Esercizio risolto: tutti i ') + tests.length + T(' casi di prova sono giusti!'), 'ok');
      renderExerciseCard();
    } else if (explicit && tests.length) {
      U.toast(all ? T('Tutti i casi di prova sono giusti') : passed + T(' casi giusti su ') + tests.length, all ? 'ok' : 'err');
    }
    renderTests();
  }

  function renderTests() {
    var pane = $('paneTests');
    var badge = $('testsBadge');
    if (!doc) { return; }
    var tests = docTests();
    var isEx = doc.kind === 'exercise';
    badge.className = 'tab-badge';
    if (results && tests.length) {
      var p = results.filter(function (r) { return r.pass; }).length;
      badge.textContent = p + '/' + tests.length;
      badge.classList.add(p === tests.length ? 'pass' : 'fail');
      badge.hidden = false;
    } else {
      badge.textContent = tests.length;
      badge.hidden = !tests.length;
    }
    pane.innerHTML = '';
    pane.appendChild(U.el('div.tests-head', null, [
      U.el('div', { style: 'flex:1;min-width:0' }, [
        U.el('h3', { text: T('Casi di prova') }),
        U.el('p', { text: isEx ? T('Per ogni nastro la macchina deve fermarsi entro ') + U.fmt(settings.verifyMaxSteps) + T(' passi con il risultato atteso.') : T('Un nastro di partenza e il risultato atteso: la verifica li prova tutti, come nelle gare.') })
      ]),
      U.button(T('Verifica'), { cls: 'pill-btn primary', icon: 'tests', onclick: function () { verify(true); }, disabled: !tests.length })
    ]));
    if (results && tests.length) {
      var passed = results.filter(function (r) { return r.pass; }).length;
      var ok = passed === tests.length;
      pane.appendChild(U.el('div.tests-summary.' + (ok ? 'pass' : 'fail'), null, [
        U.el('span.big', { text: passed + '/' + tests.length }),
        U.el('span.txt', { text: ok ? (isEx ? T('Tutti giusti: esercizio risolto!') : T('Tutti i casi di prova sono giusti.')) : T('Clicca un caso sbagliato per vedere la macchina al lavoro su quel nastro.') })
      ]));
    } else if (program && !program.ok && tests.length) {
      pane.appendChild(U.el('div.tests-summary.fail', null, [U.icon('alert'), U.el('span.txt', { text: T('Ci sono errori nelle quintuple: correggili per verificare.') })]));
    }
    var list = U.el('div.test-list');
    tests.forEach(function (t, i) {
      var res = results && results[i];
      var cls = res ? (res.pass ? 'pass' : res.status === 'timeout' ? 'timeout' : 'fail') : '';
      function kv(k, v, c) {
        return U.el('div.row', null, [U.el('span.k', { text: k }), U.el('span.v' + (v ? '' : '.empty') + (c ? '.' + c : ''), { text: v || T('vuoto') })]);
      }
      var got = null;
      if (res && !res.pass) {
        got = res.status === 'timeout' ? kv(T('Ottenuto'), T('non si ferma entro ') + U.fmt(settings.verifyMaxSteps) + T(' passi'), 'bad') : kv(T('Ottenuto'), res.output, 'bad');
      }
      var right = U.el('div', { style: 'display:flex;align-items:center;gap:4px' }, [
        res ? U.el('span.steps', { text: U.plural(res.steps, 'passo', 'passi') }) : null,
        isEx ? null : U.button('', { cls: 'icon-btn sm del', icon: 'trash', title: T('Elimina questo caso'), onclick: function (e) {
          e.stopPropagation();
          tests.splice(i, 1);
          results = null;
          touch();
          renderTests();
          verifySoon();
        } })
      ]);
      list.appendChild(U.el('div.test' + (cls ? '.' + cls : ''), { title: T('Carica questo nastro'), onclick: function () { loadTest(t); } }, [
        U.el('span.st', null, [U.icon(res ? (res.pass ? 'check' : res.status === 'timeout' ? 'alert' : 'x') : 'right')]),
        U.el('div.io', null, [kv(T('Nastro'), t.input), kv(T('Atteso'), t.expected, res && res.pass ? 'good' : ''), got]),
        right
      ]));
    });
    if (!tests.length) {
      list.appendChild(U.el('p.muted.small', { text: T('Nessun caso di prova. Aggiungine uno qui sotto: il nastro di partenza e il risultato che ti aspetti.') }));
    }
    pane.appendChild(list);
    if (!isEx) {
      var inIn = U.el('input.field', { type: 'text', placeholder: T('Nastro'), 'aria-label': T('Nastro di partenza'), spellcheck: 'false', autocomplete: 'off' });
      var outIn = U.el('input.field', { type: 'text', placeholder: T('Risultato atteso'), 'aria-label': T('Risultato atteso'), spellcheck: 'false', autocomplete: 'off' });
      var add = function () {
        tests.push({ input: norm(inIn.value), expected: norm(outIn.value) });
        results = null;
        touch();
        renderTests();
        verify(false);
        var again = $('paneTests').querySelector('.test-add input');
        if (again) { again.focus(); }
      };
      [inIn, outIn].forEach(function (inp) {
        inp.style.textTransform = settings.caseSensitive ? 'none' : 'uppercase';
        inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); add(); } });
      });
      var row = U.el('div.test-add', null, [inIn, outIn, U.button('', { cls: 'pill-btn', icon: 'plus', title: T('Aggiungi il caso di prova'), onclick: add })]);
      pane.appendChild(row);
      var cur = doc.rec.inputs[0] || '';
      if (cur && run && run.halted) {
        var out = run.result().outputs[0];
        pane.appendChild(U.el('p.small.muted', null, [
          T('Suggerimento: il nastro attuale '),
          U.el('code', { text: cur }),
          T(' dà '),
          U.el('code', { text: out || T('vuoto') }),
          '. ',
          U.el('button.link-btn', { type: 'button', text: T('Aggiungilo come caso di prova'), style: 'border:0;background:none;color:var(--acc);font-weight:600;padding:0;cursor:pointer', onclick: function () {
            tests.push({ input: cur, expected: out });
            results = null;
            touch();
            verify(false);
          } })
        ]));
      }
    }
  }

  /* ================= editing the code from the views ================= */

  function lineStartOf(code, pos) { return code.lastIndexOf('\n', pos - 1) + 1; }
  function lineEndOf(code, pos) { var e = code.indexOf('\n', pos); return e < 0 ? code.length : e; }

  /* Replaces the code with the smallest edit, so Ctrl+Z still works. */
  function editCode(next) {
    var old = editor.getValue();
    if (next === old) { return; }
    var a = 0;
    while (a < old.length && a < next.length && old.charCodeAt(a) === next.charCodeAt(a)) { a++; }
    var b = 0;
    while (b < old.length - a && b < next.length - a && old.charCodeAt(old.length - 1 - b) === next.charCodeAt(next.length - 1 - b)) { b++; }
    editor.replaceRange(a, old.length - b, next.slice(a, next.length - b));
    if (editor.getValue() !== next) { editor.setValue(next, true); }
    onCode(editor.getValue());
    compileSoon.flush();
  }

  function applyEdits(edits) {
    var code = editor.getValue();
    edits.slice().sort(function (x, y) { return y.from - x.from; }).forEach(function (e) {
      code = code.slice(0, e.from) + e.text + code.slice(e.to);
    });
    editCode(code);
  }

  function removalEdit(code, sr) {
    var ls = lineStartOf(code, sr.from);
    var le = lineEndOf(code, sr.to);
    if (!code.slice(ls, sr.from).trim() && !code.slice(sr.to, le).trim()) {
      if (le < code.length) { return { from: ls, to: le + 1, text: '' }; }
      return { from: ls > 0 ? ls - 1 : ls, to: le, text: '' };
    }
    var e = sr.to;
    while (code.charAt(e) === ' ' || code.charAt(e) === '\t') { e++; }
    return { from: sr.from, to: e, text: '' };
  }

  /* The way a state is already written in the code (fine, Fine, FINE...),
     so that edits from the views keep the style of the program. */
  function stateSpelling(name, typed) {
    if (typed && norm(typed) === name) { return TMS.stateText(typed); }
    var code = editor.getValue();
    var p = program;
    for (var i = 0; i < p.sourceRules.length; i++) {
      var sr = p.sourceRules[i];
      if (!sr.ok) { continue; }
      for (var j = 0; j < sr.spans.length; j++) {
        var sp = sr.spans[j];
        if ((sp.type === 0 || sp.type === 2) && sp.group == null) {
          var r = p.rules[sr.rules[0]];
          if ((sp.type === 0 ? r.state : r.next) === name) { return code.slice(sp.from, sp.to).trim(); }
        }
      }
    }
    return TMS.stateText(name);
  }
  function ruleTextFor(rule) {
    return TMS.ruleText(rule, { state: stateSpelling(rule.state), next: stateSpelling(rule.next, rule.nextTyped) });
  }

  function sameKey(r, rule) {
    return r.state === rule.state && r.read.join('\u0000') === rule.read.join('\u0000');
  }

  var viewsApp = {
    addRule: function (rule) {
      var p = program;
      var code = editor.getValue();
      var text = ruleTextFor(rule);
      var clash = p.active.find(function (ri) { return sameKey(p.rules[ri], rule); });
      if (clash != null) {
        var csr = p.sourceRules[p.rules[clash].source];
        if (csr.rules.length === 1) {
          applyEdits([{ from: csr.from, to: csr.to, text: text }]);
          U.toast(T('Regola sostituita alla riga ') + (csr.line + 1), 'ok');
          return true;
        }
      }
      var lastSrc = null;
      p.sourceRules.forEach(function (sr) {
        if (sr.ok && sr.rules.some(function (ri) { return p.rules[ri].state === rule.state; })) { lastSrc = sr; }
      });
      var at;
      var line;
      if (lastSrc) {
        var le = lineEndOf(code, lastSrc.to);
        var indent = /^[ \t]*/.exec(code.slice(lineStartOf(code, lastSrc.from)))[0];
        applyEdits([{ from: le, to: le, text: '\n' + indent + text }]);
        line = lastSrc.line + 1;
      } else {
        var trimmed = code.replace(/\s+$/, '');
        at = trimmed.length;
        applyEdits([{ from: at, to: code.length, text: (at ? '\n' : '') + text + '\n' }]);
        line = trimmed ? trimmed.split('\n').length : 0;
      }
      editor.reveal(line, false);
      U.toast(T('Regola aggiunta alla riga ') + (line + 1), 'ok');
      return true;
    },
    updateRule: function (ri, rule) {
      var p = program;
      var r = p.rules[ri];
      var src = p.sourceRules[r.source];
      if (src.rules.length > 1) { return T('Questa regola è scritta con una classe: modificala nel codice.'); }
      var code = editor.getValue();
      var edits = [{ from: src.from, to: src.to, text: ruleTextFor(rule) }];
      var clash = p.active.find(function (x) { return x !== ri && sameKey(p.rules[x], rule); });
      if (clash != null) {
        var csr = p.sourceRules[p.rules[clash].source];
        if (csr !== src && csr.rules.length === 1) { edits.push(removalEdit(code, csr)); }
      }
      applyEdits(edits);
      return true;
    },
    deleteRule: function (ri) {
      var p = program;
      var src = p.sourceRules[p.rules[ri].source];
      if (src.rules.length > 1) { viewsApp.gotoRule(ri); U.toast(T('Regola scritta con una classe: modificala nel codice'), 'info'); return; }
      applyEdits([removalEdit(editor.getValue(), src)]);
      U.toast(isMobile() ? T('Regola eliminata') : T('Regola eliminata (Ctrl+Z per annullare)'), 'ok');
    },
    renameState: function (name) {
      if (name === E.INITIAL_STATE) { U.toast(T('Lo stato 0 è quello iniziale: il suo nome non si può cambiare'), 'info'); return; }
      U.prompt(T('Rinomina lo stato'), T('Nuovo nome per lo stato «') + E.showState(name) + '»:', E.showState(name), function (v) {
        var problem = TMS.stateNameProblem(v);
        if (problem) { return problem; }
        var nn = norm(v);
        if (nn !== name && program.stateIndex.has(nn)) { return T('Esiste già uno stato con questo nome.'); }
        return '';
      }).then(function (v) {
        if (v == null) { return; }
        var nn = norm(v);
        if (nn === name) { return; }
        var p = program;
        var edits = [];
        var skipped = false;
        p.sourceRules.forEach(function (sr) {
          if (!sr.ok) { return; }
          sr.spans.forEach(function (sp) {
            if (sp.type !== 0 && sp.type !== 2) { return; }
            var uses = sr.rules.some(function (ri) { return (sp.type === 0 ? p.rules[ri].state : p.rules[ri].next) === name; });
            if (!uses) { return; }
            if (sp.group != null) { skipped = true; return; }
            edits.push({ from: sp.from, to: sp.to, text: TMS.stateText(v) });
          });
        });
        if (doc.rec.layout[name]) { doc.rec.layout[nn] = doc.rec.layout[name]; delete doc.rec.layout[name]; }
        applyEdits(edits);
        if (skipped) { U.toast(T('Alcune regole usano lo stato dentro una classe: controllale nel codice'), 'info'); }
        else { U.toast(T('Stato rinominato in ') + E.showState(nn), 'ok'); }
      });
    },
    deleteState: function (name) {
      var p = program;
      var involved = p.sourceRules.filter(function (sr) {
        return sr.ok && sr.rules.some(function (ri) { return p.rules[ri].state === name || p.rules[ri].next === name; });
      });
      var singles = involved.filter(function (sr) { return sr.rules.length === 1; });
      var classes = involved.length - singles.length;
      U.confirm(T('Eliminare lo stato «') + E.showState(name) + '»?',
        (singles.length ? T('Verranno eliminate ') + U.plural(singles.length, 'regola', 'regole') + T(' che partono da questo stato o ci arrivano.') : T('Nessuna regola da eliminare.')) +
        (classes ? T(' Le regole scritte con una classe vanno modificate nel codice.') : ''), T('Elimina'), true).then(function (ok) {
        if (!ok) { return; }
        var code = editor.getValue();
        delete doc.rec.layout[name];
        applyEdits(singles.map(function (sr) { return removalEdit(code, sr); }));
      });
    },
    gotoRule: function (ri) {
      var r = program.rules[ri];
      if (!r) { return; }
      var src = program.sourceRules[r.source];
      if (isMobile()) { setMtab('code'); }
      else { setSide('code'); }
      editor.selectRange(src.from, src.to, true);
    },
    saveLayout: function (positions) {
      if (!doc) { return; }
      doc.rec.layout = positions;
      touch();
    },
    seek: function (s) {
      pause();
      if (run) { show(s, { follow: true }); }
    }
  };

  /* ---------- format: align the quintuples in columns ---------- */

  function formatCode() {
    compileSoon.flush();
    var code = editor.getValue();
    var p = program;
    var lines = code.split('\n');
    var starts = [];
    var acc = 0;
    lines.forEach(function (l) { starts.push(acc); acc += l.length + 1; });
    var byLine = new Map();
    p.sourceRules.forEach(function (sr) {
      if (!byLine.has(sr.line)) { byLine.set(sr.line, []); }
      byLine.get(sr.line).push(sr);
    });
    var errLines = new Set(p.errors.map(function (e) { return e.line; }));
    var widths = {};
    var plan = [];
    lines.forEach(function (l, i) {
      var srs = byLine.get(i);
      if (!srs || errLines.has(i) || srs.some(function (sr) { return !sr.ok || sr.spans.length !== sr.parts; })) { return; }
      var lead = l.slice(0, srs[0].from - starts[i]);
      if (lead.trim()) { return; }
      for (var j = 1; j < srs.length; j++) { if (code.slice(srs[j - 1].to, srs[j].from).trim()) { return; } }
      var tail = l.slice(srs[srs.length - 1].to - starts[i]).trim();
      var ps = srs.map(function (sr) { return sr.spans.map(function (sp) { return code.slice(sp.from, sp.to).trim(); }); });
      plan.push({ i: i, lead: lead, tail: tail, ps: ps });
      if (ps.length === 1) {
        var n = ps[0].length;
        widths[n] = widths[n] || [];
        ps[0].forEach(function (t, k) { widths[n][k] = Math.max(widths[n][k] || 0, t.length); });
      }
    });
    plan.forEach(function (pl) {
      if (pl.ps.length === 1) {
        var w = widths[pl.ps[0].length];
        pl.text = '(' + pl.ps[0].map(function (t, k) { return k < pl.ps[0].length - 1 ? (t + ',').padEnd(w[k] + 2) : t; }).join('') + ')';
      } else {
        pl.text = pl.ps.map(function (ps) { return '(' + ps.join(', ') + ')'; }).join(' ');
      }
    });
    var commentCol = 0;
    plan.forEach(function (pl) { if (pl.tail && pl.ps.length === 1) { commentCol = Math.max(commentCol, (pl.lead + pl.text).length); } });
    plan.forEach(function (pl) {
      var body = pl.lead + pl.text;
      if (pl.tail) {
        var pad = pl.ps.length === 1 && commentCol - body.length <= 24 ? commentCol - body.length + 2 : 2;
        body += ' '.repeat(pad) + pl.tail;
      }
      lines[pl.i] = body;
    });
    var next = lines.join('\n');
    if (next === code) {
      U.toast(p.errors.length ? T('Le righe con errori non sono state toccate') : T('Le quintuple sono già in colonna'), 'info');
      return;
    }
    editCode(next);
    U.toast(T('Quintuple allineate in colonna'), 'ok');
  }

  /* ================= views & panels ================= */

  function setView(v) {
    appEl.dataset.view = v;
    settings.view = v;
    touch();
    renderViewTools();
    if (v === 'trace') { trace.render(); }
    if (isMobile()) { appEl.dataset.mtab = v; }
  }

  function setSide(s) {
    appEl.dataset.side = s;
    if (isMobile()) { appEl.dataset.mtab = s; }
    if (s === 'tests' && !results && docTests().length && program && program.ok) { verify(false); }
    if (s === 'code') { setTimeout(function () { editor.remeasure(); }, 0); }
  }

  function setMtab(tab) {
    appEl.dataset.mtab = tab;
    if (tab === 'code' || tab === 'tests') { setSide(tab); }
    else { appEl.dataset.view = tab; renderViewTools(); if (tab === 'trace') { trace.render(); } }
  }

  function renderViewTools() {
    var host = $('viewTools');
    host.innerHTML = '';
    var v = appEl.dataset.view;
    if (v === 'diagram') {
      host.appendChild(U.button('', { cls: 'icon-btn sm', icon: 'layout', title: T('Riordina il diagramma'), onclick: function () { diagram.relayout(); } }));
      host.appendChild(U.button('', { cls: 'icon-btn sm', icon: 'download', title: T('Esporta il diagramma come immagine'), onclick: function (e) {
        U.openMenu(e.currentTarget, [
          { label: T('Immagine SVG'), icon: 'image', action: exportSVG },
          { label: T('Immagine PNG'), icon: 'image', action: exportPNG }
        ]);
      } }));
    } else if (v === 'table') {
      host.appendChild(U.el('span.tool-note', { text: T('Clicca una casella per aggiungere o cambiare una regola') }));
    } else if (v === 'trace') {
      host.appendChild(U.el('span.tool-note', { text: T('Clicca una riga per andare a quel passo') }));
    }
  }

  function safeFileName(s) { return (s || T('programma')).replace(/[\\/:*?"<>|]+/g, '-').trim() || T('programma'); }

  function exportSVG() {
    var out = diagram.exportSVG();
    U.download(safeFileName(docName()) + T(' - diagramma.svg'), out.text, 'image/svg+xml');
  }
  function exportPNG() {
    diagram.exportPNG().then(function (blob) {
      U.download(safeFileName(docName()) + T(' - diagramma.png'), blob);
    }, function () { U.toast(T('Esportazione non riuscita'), 'err'); });
  }

  function downloadCode() {
    U.download(safeFileName(docName()) + '.txt', editor.getValue());
  }

  /* ================= dialogs ================= */

  function openExamples() {
    var grid = U.el('div.card-grid');
    TMS.examples.forEach(function (ex) {
      var inputs = ex.tapes || [ex.tape];
      grid.appendChild(U.el('button.card', { type: 'button', onclick: function () { U.closeDialog(); loadExample(ex); } }, [
        U.el('span.tag', { text: ex.tag }),
        U.el('h3', { text: ex.title, style: 'padding-right:64px' }),
        U.el('p', { text: ex.description }),
        U.el('div.mini', null, [U.el('span', { text: inputs.filter(Boolean).join(' · ') || T('nastro vuoto') }), U.el('span.arr', { text: '→' }), U.el('span.out', { text: ex.expected == null ? '…' : (ex.expected || T('vuoto')) })])
      ]));
    });
    U.openDialog(T('Esempi'), U.el('div', null, [
      U.el('p.lead', { text: T('Macchine pronte e commentate, dalle più semplici alle più furbe. Si aprono come copia: puoi cambiarle come vuoi.') }),
      grid
    ]));
  }

  function loadExample(ex, first) {
    var inputs = (ex.tapes || [ex.tape]).slice();
    if (first != null) { inputs[0] = first; }
    var rec = programs.find(function (p) { return p.exampleId === ex.id && p.code === ex.code; });
    if (rec) {
      rec.inputs = inputs;
      rec.updated = Date.now();
    } else {
      rec = newRecord(ex.title, ex.code, inputs, { exampleId: ex.id });
      if (ex.expected != null) { rec.tests = [{ input: (ex.tapes || [ex.tape])[0], expected: ex.expected }]; }
      programs.push(rec);
    }
    openProgram(rec);
  }

  function openExercises() {
    var list = TMS.exercises.list;
    var solved = list.filter(function (e) { return exState[e.id] && exState[e.id].solved; }).length;
    var body = U.el('div');
    body.appendChild(U.el('p.lead', { text: T('Ogni esercizio ha dei casi di prova: scrivi le quintuple, premi Verifica e il simulatore controlla il tuo programma, come in una gara.') }));
    body.appendChild(U.el('div', { style: 'display:flex;justify-content:space-between;font-size:12.5px;color:var(--muted)' }, [U.el('span', { text: T('I tuoi progressi') }), U.el('b', { text: solved + T(' su ') + list.length + T(' risolti'), style: 'color:var(--ink)' })]));
    var bar = U.el('div.progress-bar', null, [U.el('i', { style: 'width:' + (solved / list.length * 100) + '%' })]);
    body.appendChild(bar);
    [1, 2, 3].forEach(function (level) {
      body.appendChild(U.el('div.group-title', { text: TMS.exercises.levels[level] }));
      var grid = U.el('div.card-grid');
      list.filter(function (e) { return e.level === level; }).forEach(function (ex) {
        var st = exState[ex.id];
        var started = st && st.code && st.code !== starterCode(ex);
        grid.appendChild(U.el('button.card' + (st && st.solved ? '.solved' : ''), { type: 'button', onclick: function () { U.closeDialog(); openExercise(ex.id); if (isMobile()) { setMtab('code'); } } }, [
          st && st.solved ? U.el('span.done', { title: T('Risolto') }, [U.icon('check')]) : (started ? U.el('span.tag', { text: T('In corso') }) : null),
          U.el('h3', { text: ex.title, style: 'padding-right:60px' }),
          U.el('p', { text: ex.summary }),
          U.el('div.mini', null, [U.el('span', { text: ex.examples[0].input || T('vuoto') }), U.el('span.arr', { text: '→' }), U.el('span.out', { text: ex.examples[0].expected || T('vuoto') })])
        ]));
      });
      body.appendChild(grid);
    });
    U.openDialog(T('Esercizi'), body);
  }

  function openPrograms() {
    var body = U.el('div');
    body.appendChild(U.el('div.share-actions', { style: 'margin-bottom:14px' }, [
      U.button(T('Nuovo programma'), { cls: 'pill-btn primary', icon: 'plus', onclick: function () { U.closeDialog(); newProgram(); } }),
      U.button(T('Apri un file…'), { icon: 'upload', onclick: function () { U.closeDialog(); openFile(); } }),
      U.button(T('Scarica questo'), { icon: 'download', onclick: downloadCode })
    ]));
    var list = U.el('div.prog-list');
    programs.slice().sort(function (a, b) { return (b.updated || 0) - (a.updated || 0); }).forEach(function (p) {
      var isCur = doc && doc.kind === 'program' && doc.id === p.id;
      var rules = (p.code.match(/\(/g) || []).length;
      function act(icon, title, fn) {
        return U.button('', { cls: 'icon-btn sm', icon: icon, title: title, onclick: function (e) { e.stopPropagation(); fn(); } });
      }
      list.appendChild(U.el('div.prog' + (isCur ? '.current' : ''), { onclick: function () { U.closeDialog(); openProgram(p); } }, [
        U.icon(p.exampleId ? 'bulb' : 'file'),
        U.el('div', { style: 'min-width:0' }, [U.el('div.nm', { text: p.name }), U.el('div.meta2', { text: U.timeAgo(p.updated || Date.now()) + T(' · circa ') + U.plural(rules, 'regola', 'regole') })]),
        U.el('div.acts', null, [
          act('edit', T('Rinomina'), function () {
            U.prompt(T('Rinomina il programma'), null, p.name).then(function (v) {
              if (!v) { openPrograms(); return; }
              p.name = v;
              if (isCur) { $('fileName').textContent = v; $('limTitle').textContent = v; document.title = v + ' · TMS2'; }
              touch();
              openPrograms();
            });
          }),
          act('dup', T('Duplica'), function () {
            var copy = newRecord(p.name + T(' (copia)'), p.code, p.inputs, { tests: JSON.parse(JSON.stringify(p.tests || [])), layout: JSON.parse(JSON.stringify(p.layout || {})) });
            programs.push(copy);
            touch();
            openPrograms();
          }),
          act('trash', T('Elimina'), function () {
            U.confirm(T('Eliminare «') + p.name + '»?', T('Il programma verrà cancellato da questo browser.'), T('Elimina'), true).then(function (ok) {
              if (!ok) { openPrograms(); return; }
              programs = programs.filter(function (x) { return x !== p; });
              if (isCur) {
                var other = programs.slice().sort(function (a, b) { return (b.updated || 0) - (a.updated || 0); })[0];
                if (other) { openProgram(other); } else { newProgram(); }
              }
              touch();
              openPrograms();
            });
          })
        ])
      ]));
    });
    body.appendChild(list);
    var started = TMS.exercises.list.filter(function (ex) { var s = exState[ex.id]; return s && (s.solved || (s.code && s.code !== starterCode(ex))); });
    if (started.length) {
      body.appendChild(U.el('div.group-title', { text: T('Esercizi'), style: 'margin-top:20px' }));
      var exList = U.el('div.prog-list');
      started.forEach(function (ex) {
        var isCur = doc && doc.kind === 'exercise' && doc.id === ex.id;
        exList.appendChild(U.el('div.prog' + (isCur ? '.current' : ''), { onclick: function () { U.closeDialog(); openExercise(ex.id); } }, [
          U.icon(exState[ex.id].solved ? 'check' : 'target'),
          U.el('div', null, [U.el('div.nm', { text: ex.title }), U.el('div.meta2', { text: (exState[ex.id].solved ? 'risolto' : T('in corso')) + ' · ' + TMS.exercises.levels[ex.level] })])
        ]));
      });
      body.appendChild(exList);
    }
    body.appendChild(U.el('p.small.muted', { style: 'margin:16px 0 0', text: T('I programmi restano salvati in questo browser. Per portarli altrove scaricali o condividili con un link.') }));
    U.openDialog(T('I miei programmi'), body);
  }

  function newProgram() {
    var rec = newRecord(T('Programma'), '', ['']);
    var n = 1;
    var names = new Set(programs.map(function (p) { return p.name; }));
    while (names.has(T('Programma ') + n)) { n++; }
    rec.name = T('Programma ') + n;
    programs.push(rec);
    openProgram(rec);
    if (isMobile()) { setMtab('code'); }
    setTimeout(function () { editor.focus(); }, 50);
  }

  function openFile() {
    U.pickFile().then(function (f) {
      if (!f) { return; }
      var rec = newRecord(f.name.replace(/\.[^.]+$/, '') || T('Programma'), f.text.replace(/\r\n?/g, '\n'), ['']);
      programs.push(rec);
      openProgram(rec);
      U.toast(T('Aperto «') + rec.name + '»', 'ok');
    });
  }

  function openShare() {
    var data = {
      name: docName(),
      code: doc.rec.code,
      inputs: doc.rec.inputs.slice(0, program ? program.tapes : 1)
    };
    if (doc.kind === 'program' && docTests().length) { data.tests = docTests(); }
    if (doc.kind === 'exercise') { data.exercise = doc.id; }
    if (settings.caseSensitive) { data.caseSensitive = true; }
    TMS.share.encode(data).then(function (token) {
      var url = TMS.share.link(token);
      var qr = TMS.share.qrSvg(url);
      var input = U.el('input.field', { type: 'text', readonly: true, 'aria-label': 'Link', value: url });
      input.addEventListener('focus', function () { input.select(); });
      var copyBtn = U.button(T('Copia'), { cls: 'pill-btn primary', icon: 'copy', onclick: function () {
        U.copy(url).then(function (ok) { U.toast(ok ? T('Link copiato') : T('Copia non riuscita: seleziona il link e copialo'), ok ? 'ok' : 'err'); });
      } });
      var left = U.el('div', { style: 'min-width:0' }, [
        U.el('p.lead', { text: T('Chi apre il link trova questo programma con il suo nastro') + (data.tests ? T(' e i casi di prova') : '') + '. Tutto è dentro il link: niente account, niente server.' }),
        U.el('div.share-link', null, [input, copyBtn]),
        U.el('div.share-actions', null, [
          qr ? U.button(T('QR a tutto schermo'), { icon: 'qr', onclick: function () { showQrFull(qr, docName()); } }) : null,
          navigator.share ? U.button(T('Invia…'), { icon: 'share', onclick: function () { navigator.share({ title: docName() + ' · TMS2', url: url }).catch(function () {}); } }) : null,
          U.button(T('Modalità LIM'), { icon: 'present', onclick: function () { U.closeDialog(); setLim(true); } })
        ])
      ]);
      if (doc.kind === 'exercise') {
        var exUrl = location.href.split('#')[0] + '#e=' + doc.id;
        left.appendChild(U.el('div', { style: 'margin-top:18px' }, [
          U.el('p.small.muted', { text: T('Per assegnare l\'esercizio alla classe, senza la tua soluzione:'), style: 'margin:0 0 6px' }),
          U.el('div.share-link', { style: 'margin:0' }, [
            U.el('input.field', { type: 'text', readonly: true, value: exUrl, 'aria-label': T('Link all\'esercizio') }),
            U.button(T('Copia'), { icon: 'link', onclick: function () { U.copy(exUrl).then(function (ok) { U.toast(ok ? T('Link all\'esercizio copiato') : T('Copia non riuscita'), ok ? 'ok' : 'err'); }); } })
          ])
        ]));
      }
      var right = qr ? U.el('div.qr', { html: qr, title: T('Inquadra con il telefono') }) : U.el('p.small.muted', { text: T('Il programma è troppo lungo per un codice QR: usa il link.'), style: 'max-width:200px' });
      U.openDialog(T('Condividi'), U.el('div.share-box', null, [left, right]));
    }, function () {
      U.toast(T('Non è stato possibile creare il link'), 'err');
    });
  }

  function showQrFull(svgText, title) {
    var box = $('qrFull');
    box.innerHTML = '';
    box.appendChild(U.el('div.qr-box', { html: svgText }));
    box.appendChild(U.el('div', { text: title }));
    box.appendChild(U.el('div', { text: T('Tocca per chiudere'), style: 'font-size:13px;font-weight:500;opacity:.6' }));
    box.hidden = false;
    box.onclick = function () { box.hidden = true; };
  }

  function openSettings() {
    function toggleRow(title, desc, value, onchange) {
      var inp = U.el('input', { type: 'checkbox' });
      inp.checked = !!value;
      inp.addEventListener('change', function () { onchange(inp.checked); });
      return U.el('label.setting', null, [U.el('div.txt', null, [U.el('b', { text: title }), U.el('span', { text: desc })]), U.el('span.switch', null, [inp, U.el('i')])]);
    }
    var size = U.el('input', { type: 'range', min: 12, max: 20, step: 1, value: settings.codeSize, 'aria-label': T('Dimensione del codice'), style: 'width:140px' });
    var sizeOut = U.el('output', { text: settings.codeSize + ' px', style: 'min-width:44px;text-align:right;font:600 12.5px var(--font-code)' });
    function sizeFill() { size.style.setProperty('--fill', ((settings.codeSize - 12) / 8 * 100) + '%'); }
    sizeFill();
    size.addEventListener('input', function () {
      settings.codeSize = Number(size.value);
      sizeOut.textContent = settings.codeSize + ' px';
      sizeFill();
      document.documentElement.style.setProperty('--code-size', settings.codeSize + 'px');
      editor.remeasure();
      touch();
    });
    var limit = U.el('select.field', { 'aria-label': T('Pausa dopo'), style: 'font-family:var(--font-ui)' });
    [[100000, T('100.000 passi')], [1000000, T('1 milione di passi')], [10000000, T('10 milioni di passi')]].forEach(function (o) {
      var opt = U.el('option', { value: o[0], text: o[1] });
      if (o[0] === settings.maxSteps) { opt.selected = true; }
      limit.appendChild(opt);
    });
    limit.addEventListener('change', function () { settings.maxSteps = Number(limit.value); touch(); reset(); });
    // Language: saved for TMS2 and for the M&S sites (same key), then the app starts again in it.
    var langSel = U.el('select.field', { 'aria-label': 'Lingua · Language', style: 'font-family:var(--font-ui)' });
    [['it', 'Italiano'], ['en', 'English']].forEach(function (o) {
      var opt = U.el('option', { value: o[0], text: o[1] });
      if (o[0] === TMS.lang) { opt.selected = true; }
      langSel.appendChild(opt);
    });
    langSel.addEventListener('change', function () {
      try { localStorage.setItem('ms-lang', langSel.value); } catch (e) {}
      var u = new URL(location.href);
      if (u.searchParams.has('lang')) { u.searchParams.delete('lang'); location.replace(u.href); } else { location.reload(); }
    });
    var body = U.el('div.settings', null, [
      U.el('div.setting', null, [U.el('div.txt', null, [U.el('b', { text: 'Lingua · Language' }), U.el('span', { text: T('Il programma si riapre nella lingua scelta.') })]), langSel]),
      toggleRow(T('Distingui maiuscole e minuscole'), T('Di solito tutto diventa maiuscolo, come nel simulatore della scuola. Attivalo per usare anche le minuscole come simboli diversi.'), settings.caseSensitive, function (on) {
        settings.caseSensitive = on;
        appEl.classList.toggle('case-sensitive', on);
        touch();
        $('tapeInputs').dataset.k = '';
        compile();
      }),
      toggleRow(T('Tema chiaro'), T('Più leggibile con tanta luce o sul proiettore.'), document.documentElement.getAttribute('data-theme') === 'light', function (on) { setTheme(on ? 'light' : 'dark'); }),
      toggleRow(T('Riduci le animazioni'), T('Il nastro e il diagramma si aggiornano senza movimenti.'), settings.reduceMotion, function (on) {
        settings.reduceMotion = on;
        document.body.classList.toggle('reduce-motion', on);
        touch();
      }),
      U.el('div.setting', null, [U.el('div.txt', null, [U.el('b', { text: T('Dimensione del codice') }), U.el('span', { text: T('Il testo delle quintuple nell\'editor.') })]), size, sizeOut]),
      U.el('div.setting', null, [U.el('div.txt', null, [U.el('b', { text: T('Metti in pausa dopo') }), U.el('span', { text: T('Se la macchina non si ferma, l\'esecuzione si interrompe e chiede se continuare.') })]), limit])
    ]);
    U.openDialog(T('Impostazioni'), body, { narrow: true });
  }

  function openShortcuts() {
    var rows = [
      [['F5'], T('Esegui da capo')], [['Ctrl', T('Invio')], T('Esegui da capo, anche dall\'editor')],
      [[T('Spazio')], T('Avvia o metti in pausa')], [['→'], T('Un passo avanti')], [['←'], T('Un passo indietro')],
      [['Alt', '→'], T('Un passo avanti, anche dall\'editor')], [['Home'], T('Torna all\'inizio')], [[T('Fine')], T('Vai alla fine')],
      [['Ctrl', '/'], T('Commenta o scommenta le righe')], [['Ctrl', 'S'], T('Scarica le quintuple')],
      [['L'], T('Modalità LIM')], [['?'], T('Questo elenco')], [['Esc'], T('Chiudi finestre e menu')]
    ];
    var grid = U.el('div.kbd-table');
    rows.forEach(function (r) {
      var keys = U.el('span', { style: 'display:flex;gap:4px' });
      r[0].forEach(function (k) { keys.appendChild(U.el('kbd', { text: k })); });
      grid.appendChild(keys);
      grid.appendChild(U.el('span', { text: r[1] }));
    });
    U.openDialog(T('Scorciatoie da tastiera'), grid, { narrow: true });
  }

  function openAbout() {
    var logo = U.svg('svg', { 'class': 'logo', 'aria-hidden': 'true' }, [U.svg('use', { href: '#logo' })]);
    var body = U.el('div', null, [
      U.el('div.about', null, [logo, U.el('div', null, [
        U.el('h3', { text: 'TMS2 · Turing Machine Simulator 2', style: 'margin:0 0 6px;font:650 18px var(--font-display)' }),
        U.el('p', { style: 'margin:0 0 10px;color:var(--ink-2)', text: T('Il simulatore di macchine di Turing per la scuola: quintuple, nastro animato, diagramma degli stati, esercizi con verifica. Funziona anche senza connessione e non raccoglie dati: i programmi restano nel tuo browser.') }),
        U.el('p', { style: 'margin:0 0 10px;color:var(--ink-2)', html: T('Creato da <b>Earl Denver Balitaan Manalili</b> e <b>Davide Scozzi</b>. Il codice è open source, con licenza MIT.') })
      ])]),
      U.el('p.small', { style: 'color:var(--ink-2)', html: T('Le quintuple si leggono esattamente come nel simulatore usato a scuola e nelle gare, <b>JSTMSimulator</b> di VittGam (turingsimulator.net, licenza MIT): stessa sintassi, stessi passi, stesso risultato.') }),
      U.el('p.small.muted', { html: T('Caratteri: Geist e Geist Mono, Martian Mono e Unbounded, con licenza SIL Open Font License 1.1. Codici QR: libreria di Kazuhiko Arase (licenza MIT).') })
    ]);
    U.openDialog(T('Informazioni'), body, { narrow: true });
  }

  function openMainMenu(anchor) {
    U.openMenu(anchor, [
      { label: T('Nuovo programma'), icon: 'plus', action: newProgram },
      { label: T('I miei programmi'), icon: 'folder', action: openPrograms },
      { label: T('Apri un file…'), icon: 'upload', action: openFile },
      { label: T('Scarica le quintuple'), icon: 'download', kbd: 'Ctrl S', action: downloadCode },
      '-',
      { label: T('Allinea le quintuple'), icon: 'align', action: formatCode },
      { label: T('Esporta il diagramma (SVG)'), icon: 'image', action: exportSVG },
      { label: T('Esporta il diagramma (PNG)'), icon: 'image', action: exportPNG },
      '-',
      isMobile() ? { label: T('Esempi'), icon: 'bulb', action: openExamples } : null,
      isMobile() ? { label: T('Esercizi'), icon: 'target', action: openExercises } : null,
      isMobile() ? { label: T('Guida'), icon: 'book', action: openGuide } : null,
      isMobile() ? '-' : null,
      { label: T('Impostazioni'), icon: 'gear', action: openSettings },
      isMobile() ? null : { label: T('Scorciatoie da tastiera'), icon: 'keyboard', kbd: '?', action: openShortcuts },
      { label: T('Informazioni'), icon: 'info', action: openAbout }
    ].filter(function (x) { return x !== null; }));
  }

  /* ---------- guide drawer ---------- */

  function openGuide() {
    U.closeDialog();
    $('drawer').hidden = false;
    $('guideBtn').classList.add('active');
    renderGuide();
    if (!isMobile()) { setTimeout(function () { $('guideSearch').focus(); }, 60); }
  }
  function closeGuide() {
    if ($('drawer').hidden) { return false; }
    $('drawer').hidden = true;
    $('guideBtn').classList.remove('active');
    return true;
  }
  function renderGuide() {
    TMS.guide.render($('guideBody'), $('guideSearch').value, function (t) {
      var inputs = (t.tapes || [t.tape || '']).slice();
      var rec = programs.find(function (p) { return p.exampleId === 'guida'; });
      if (rec) {
        rec.code = t.code;
        rec.inputs = inputs;
        rec.updated = Date.now();
      } else {
        rec = newRecord(T('Prova dalla guida'), t.code, inputs, { exampleId: 'guida' });
        programs.push(rec);
      }
      openProgram(rec);
      if (isMobile()) { closeGuide(); }
      U.toast(T('Programma caricato: premi ▶ per vederlo lavorare'), 'info');
    });
  }

  /* ---------- theme & LIM ---------- */

  function setTheme(t) {
    settings.theme = t;
    document.documentElement.setAttribute('data-theme', t);
    touch();
    requestAnimationFrame(function () { trace.refreshTheme(); });
  }

  function setLim(on) {
    document.body.classList.toggle('lim', on);
    $('limBar').hidden = !on;
    $('limBtn').classList.toggle('on', on);
    if (!on && document.fullscreenElement && document.exitFullscreen) { document.exitFullscreen().catch(function () {}); }
    requestAnimationFrame(function () {
      tapeView.measure();
      tapeView.redraw();
      diagram.fit(false);
    });
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) { document.exitFullscreen().catch(function () {}); }
    else if (document.documentElement.requestFullscreen) { document.documentElement.requestFullscreen().catch(function () { U.toast(T('Schermo intero non disponibile'), 'err'); }); }
  }

  /* ================= wiring ================= */

  function bindUI() {
    $('runBtn').addEventListener('click', restart);
    $('ctlPlay').addEventListener('click', toggle);
    $('ctlNext').addEventListener('click', function () { pause(); stepBy(1); });
    $('ctlPrev').addEventListener('click', function () { pause(); stepBy(-1); });
    $('ctlFirst').addEventListener('click', function () { pause(); if (run) { show(0, { follow: true }); } });
    $('ctlLast').addEventListener('click', function () { pause(); goEnd(); });
    $('timeline').addEventListener('input', function (e) { pause(); if (run) { show(Number(e.target.value), { follow: true }); } });

    var speed = $('speed');
    function speedUI() {
      speed.value = settings.speed;
      $('speedLabel').textContent = settings.speed >= MAX_SPEED ? 'Max' : String(settings.speed);
      speed.style.setProperty('--fill', (settings.speed / MAX_SPEED * 100) + '%');
    }
    speed.addEventListener('input', function () {
      settings.speed = Number(speed.value);
      speedUI();
      touch();
      if (playing && settings.speed >= MAX_SPEED) { goEnd(); pause(); }
    });
    speedUI();

    $('fileBtn').addEventListener('click', openPrograms);
    $('examplesBtn').addEventListener('click', openExamples);
    $('exercisesBtn').addEventListener('click', openExercises);
    $('guideBtn').addEventListener('click', function () { if (!closeGuide()) { openGuide(); } });
    $('drawerClose').addEventListener('click', closeGuide);
    $('guideSearch').addEventListener('input', U.debounce(renderGuide, 120));
    $('shareBtn').addEventListener('click', openShare);
    $('limBtn').addEventListener('click', function () { setLim(!document.body.classList.contains('lim')); });
    $('limExit').addEventListener('click', function () { setLim(false); });
    $('limFull').addEventListener('click', toggleFullscreen);
    $('themeBtn').addEventListener('click', function () {
      setTheme(document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light');
    });
    $('menuBtn').addEventListener('click', function (e) { openMainMenu(e.currentTarget); });
    $('dialogClose').addEventListener('click', function () { U.closeDialog(); });
    $('scrim').addEventListener('click', function () { U.closeDialog(); });
    $('problemsBtn').addEventListener('click', gotoProblem);
    $('formatBtn').addEventListener('click', formatCode);

    document.querySelectorAll('.ptab').forEach(function (b) {
      b.addEventListener('click', function () { setSide(b.dataset.side); });
    });
    document.querySelectorAll('.vtab').forEach(function (b) {
      b.addEventListener('click', function () { setView(b.dataset.view); });
    });
    document.querySelectorAll('.mtab').forEach(function (b) {
      b.addEventListener('click', function () { setMtab(b.dataset.mtab); });
    });

    // Quick symbols for phones and tablets.
    var keybar = $('keybar');
    ['(', ')', ',', '-', '<', '>', '#', '[', ']', '..', '\\'].forEach(function (k) {
      var b = U.el('button', { type: 'button', text: k, title: T('Inserisci ') + k });
      b.addEventListener('pointerdown', function (e) { e.preventDefault(); });
      b.addEventListener('click', function () { editor.insertAtCaret(k); });
      keybar.appendChild(b);
    });
    var tpl = U.el('button.w', { type: 'button', text: T('Regola'), title: T('Inserisci una quintupla da completare') });
    tpl.addEventListener('pointerdown', function (e) { e.preventDefault(); });
    tpl.addEventListener('click', function () { editor.insertAtCaret('(0, -, 0, -, >)'); });
    keybar.insertBefore(tpl, keybar.firstChild);

    // Splitter between the code and the machine.
    var splitter = $('splitter');
    splitter.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      splitter.setPointerCapture(e.pointerId);
      splitter.classList.add('dragging');
      function move(ev) {
        var w = U.clamp(ev.clientX, 300, Math.max(320, window.innerWidth * 0.6));
        document.documentElement.style.setProperty('--side-w', w + 'px');
        settings.sideWidth = Math.round(w);
      }
      function up() {
        splitter.classList.remove('dragging');
        splitter.removeEventListener('pointermove', move);
        splitter.removeEventListener('pointerup', up);
        splitter.removeEventListener('pointercancel', up);
        touch();
      }
      splitter.addEventListener('pointermove', move);
      splitter.addEventListener('pointerup', up);
      splitter.addEventListener('pointercancel', up);
    });
    splitter.addEventListener('dblclick', function () {
      settings.sideWidth = 0;
      document.documentElement.style.removeProperty('--side-w');
      touch();
    });

    // Bar between the tapes and the views (diagram, table, trace).
    var hsplit = $('hsplit');
    // The stage never gets shorter than its controls plus one tape
    // (--stage-min, kept up to date as the controls change size).
    var stageMin = 160;
    function updateStageMin() {
      var stage = $('stage');
      var tapes = $('tapes');
      if (!stage.getClientRects().length) { return; }
      var cs = getComputedStyle(stage);
      var h = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + parseFloat(cs.borderBottomWidth || 0) + (parseFloat(getComputedStyle(tapes).minHeight) || 0);
      Array.prototype.forEach.call(stage.children, function (child) {
        var ccs = getComputedStyle(child);
        if (child === tapes || ccs.position === 'absolute' || ccs.display === 'none') { return; }
        h += child.getBoundingClientRect().height + parseFloat(ccs.marginTop) + parseFloat(ccs.marginBottom);
      });
      stageMin = Math.ceil(h) + 1;
      document.documentElement.style.setProperty('--stage-min', stageMin + 'px');
    }
    if (window.ResizeObserver) {
      var stageParts = new ResizeObserver(updateStageMin);
      Array.prototype.forEach.call($('stage').children, function (child) { if (child.id !== 'tapes') { stageParts.observe(child); } });
    }
    window.addEventListener('resize', updateStageMin);
    updateStageMin();
    function maxStage() { return Math.max(stageMin + 10, $('main').clientHeight - 140); }
    function dragStage(h) {
      h = Math.round(U.clamp(h, stageMin, maxStage()));
      settings.stageHeight = h;
      setStageHeight(h);
    }
    hsplit.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      hsplit.setPointerCapture(e.pointerId);
      hsplit.classList.add('dragging');
      var top = $('stage').getBoundingClientRect().top;
      function move(ev) { dragStage(ev.clientY - top); }
      function up() {
        hsplit.classList.remove('dragging');
        hsplit.removeEventListener('pointermove', move);
        hsplit.removeEventListener('pointerup', up);
        hsplit.removeEventListener('pointercancel', up);
        touch();
      }
      hsplit.addEventListener('pointermove', move);
      hsplit.addEventListener('pointerup', up);
      hsplit.addEventListener('pointercancel', up);
    });
    hsplit.addEventListener('dblclick', function () {
      settings.stageHeight = 0;
      setStageHeight(0);
      touch();
    });
    hsplit.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') { return; }
      e.preventDefault();
      e.stopPropagation();
      dragStage($('stage').getBoundingClientRect().height + (e.key === 'ArrowUp' ? -30 : 30));
      touch();
    });

    document.addEventListener('keydown', onKey);
    window.addEventListener('beforeunload', function () { persist.flush(); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) { persist.flush(); } });
    window.addEventListener('hashchange', function () { openFromHash(false); });
    if (mobileQuery.addEventListener) {
      mobileQuery.addEventListener('change', function () {
        var v = appEl.dataset.view;
        appEl.dataset.mtab = isMobile() ? 'code' : appEl.dataset.mtab;
        if (!isMobile()) { appEl.dataset.side = appEl.dataset.side || 'code'; appEl.dataset.view = v; }
      });
    }
  }

  function onKey(e) {
    var t = e.target;
    var tag = t && t.tagName;
    var typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable);
    if (e.key === 'Escape') {
      if (!$('qrFull').hidden) { $('qrFull').hidden = true; e.preventDefault(); return; }
      if (U.closePopover() || U.closeMenu() || U.closeDialog() || closeGuide()) { e.preventDefault(); return; }
      if (document.body.classList.contains('lim') && !document.fullscreenElement) { setLim(false); }
      return;
    }
    if (e.key === 'F5' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
      e.preventDefault();
      if (!U.dialogOpen()) { restart(); }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 's' || e.key === 'S')) {
      e.preventDefault();
      downloadCode();
      return;
    }
    if (U.dialogOpen()) { return; }
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      e.preventDefault();
      pause();
      stepBy(e.key === 'ArrowRight' ? 1 : -1);
      return;
    }
    if (typing || e.ctrlKey || e.metaKey || e.altKey) { return; }
    if (tag === 'BUTTON' && (e.key === ' ' || e.key === 'Enter')) { return; }
    switch (e.key) {
      case ' ': e.preventDefault(); toggle(); break;
      case 'ArrowRight': e.preventDefault(); pause(); stepBy(1); break;
      case 'ArrowLeft': e.preventDefault(); pause(); stepBy(-1); break;
      case 'Home': e.preventDefault(); pause(); if (run) { show(0, { follow: true }); } break;
      case 'End': e.preventDefault(); pause(); goEnd(); break;
      case 'l': case 'L': setLim(!document.body.classList.contains('lim')); break;
      case '?': openShortcuts(); break;
      default: break;
    }
  }

  /* ---------- links: #p=<program>, #e=<exercise>, #esempio=<example>[&nastro=<input>] ---------- */

  function clearHash() {
    if (location.hash && history.replaceState) { history.replaceState(null, '', location.pathname + location.search); }
  }

  function openFromHash(first) {
    var shared = TMS.share.fromLocation();
    var exMatch = /[#&]e=([\w-]+)/.exec(location.hash);
    var sampleMatch = /[#&]esempio=([\w-]+)/.exec(location.hash);
    if (shared) {
      clearHash();
      return shared.then(importShared, function () {
        U.toast(T('Il link non è valido o è incompleto'), 'err');
        if (first) { openInitial(); }
      });
    }
    if (exMatch) {
      clearHash();
      if (openExercise(exMatch[1])) {
        if (isMobile()) { setMtab('code'); }
        return Promise.resolve();
      }
      U.toast(T('Esercizio non trovato'), 'err');
    }
    if (sampleMatch) {
      var tapeMatch = /[#&]nastro=([^&]*)/.exec(location.hash);
      var sample = TMS.examples.find(function (x) { return x.id === sampleMatch[1]; });
      clearHash();
      if (sample) {
        var input = null;
        if (tapeMatch) { try { input = decodeURIComponent(tapeMatch[1]); } catch (err) { input = null; } }
        loadExample(sample, input);
        U.toast(sample.title + T(': premi Esegui'), 'ok');
        return Promise.resolve();
      }
      U.toast(T('Esempio non trovato'), 'err');
    }
    if (first) { openInitial(); }
    return Promise.resolve();
  }

  function importShared(data) {
    if (typeof data.caseSensitive === 'boolean' && data.caseSensitive !== settings.caseSensitive) {
      settings.caseSensitive = data.caseSensitive;
      appEl.classList.toggle('case-sensitive', data.caseSensitive);
      U.toast(data.caseSensitive ? T('Questo programma distingue maiuscole e minuscole') : T('Maiuscole e minuscole tornano uguali'), 'info');
    }
    if (data.exercise && TMS.exercises.byId(data.exercise)) {
      openExercise(data.exercise);
      var mine = doc.rec.code;
      if (data.code === mine) { return; }
      if (!mine.trim() || mine === starterCode(doc.ex)) { setCode(data.code); U.toast(T('Soluzione aperta dal link'), 'ok'); return; }
      U.confirm(T('Sostituire il tuo codice?'), T('Il link contiene una soluzione per «') + doc.ex.title + T('». Vuoi metterla al posto del tuo codice per questo esercizio?'), T('Sostituisci')).then(function (ok) {
        if (ok) { setCode(data.code); }
      });
      return;
    }
    var inputs = Array.isArray(data.inputs) ? data.inputs.map(function (s) { return String(s == null ? '' : s); }) : [''];
    var rec = newRecord(String(data.name || T('Programma condiviso')).slice(0, 80), String(data.code), inputs);
    if (Array.isArray(data.tests)) {
      rec.tests = data.tests.filter(function (t) { return t && typeof t === 'object'; }).map(function (t) { return { input: String(t.input || ''), expected: String(t.expected || '') }; });
    }
    programs.push(rec);
    openProgram(rec);
    U.toast(T('Programma aperto dal link'), 'ok');
  }

  function openInitial() {
    if (lastRef && lastRef.kind === 'exercise' && openExercise(lastRef.id)) { return; }
    var rec = lastRef && programs.find(function (p) { return p.id === lastRef.id; });
    if (!rec && programs.length) { rec = programs.slice().sort(function (a, b) { return (b.updated || 0) - (a.updated || 0); })[0]; }
    if (!rec) {
      rec = newRecord(TMS.welcome.name, TMS.welcome.code, [TMS.welcome.tape]);
      rec.tests = [{ input: '1011', expected: '1100' }, { input: '111', expected: '1000' }];
      programs.push(rec);
    }
    openProgram(rec);
  }

  /* ================= start ================= */

  // Height of the stage chosen with the bar under it (0 = automatic).
  function setStageHeight(h) {
    if (h) { document.documentElement.style.setProperty('--stage-h', h + 'px'); }
    else { document.documentElement.style.removeProperty('--stage-h'); }
    appEl.classList.toggle('stage-sized', !!h);
  }

  function boot() {
    if (settings.theme === 'light' || settings.theme === 'dark') { document.documentElement.setAttribute('data-theme', settings.theme); }
    document.body.classList.toggle('reduce-motion', !!settings.reduceMotion);
    appEl.classList.toggle('case-sensitive', !!settings.caseSensitive);
    if (settings.codeSize) { document.documentElement.style.setProperty('--code-size', settings.codeSize + 'px'); }
    if (settings.sideWidth) { document.documentElement.style.setProperty('--side-w', settings.sideWidth + 'px'); }
    setStageHeight(settings.stageHeight);
    if (['diagram', 'table', 'trace'].indexOf(settings.view) === -1) { settings.view = 'diagram'; }
    appEl.dataset.view = settings.view;
    appEl.dataset.side = 'code';
    appEl.dataset.mtab = 'code';

    editor = new TMS.Editor($('editor'), {
      onChange: onCode,
      onCaret: function (pos, line) {
        caret.pos = pos;
        caret.line = line;
        updateAssist();
      }
    });
    tapeView = new TMS.TapeView($('tapes'));
    diagram = new TMS.DiagramView($('viewDiagram'), viewsApp);
    table = new TMS.TableView($('viewTable'), viewsApp);
    trace = new TMS.TraceView($('viewTrace'), viewsApp);
    bindUI();
    renderViewTools();
    openFromHash(true);

    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !/^(localhost|127\.)/.test(location.hostname)) {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
  }

  TMS.app = {
    get program() { return program; },
    get run() { return run; },
    get step() { return step; },
    show: function (s) { show(s, { follow: true }); },
    restart: restart,
    openExercise: openExercise,
    openExamples: openExamples,
    openExercises: openExercises,
    openShare: openShare,
    setLim: setLim,
    setView: setView,
    setSide: setSide,
    setMtab: setMtab,
    loadExample: function (id) { var ex = TMS.examples.find(function (x) { return x.id === id; }); if (ex) { loadExample(ex); } }
  };

  if (TMS.translatePage) { TMS.translatePage(document.body); }
  boot();
})();
