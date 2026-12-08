/* TMS2 landing page. Every machine on this page runs on the real engine of
   the simulator (app/js/engine.js), with the examples and exercises of the
   simulator itself: nothing here is a recording. */
(function () {
  'use strict';
  var TMS = window.TMS;
  var E = TMS.engine;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var totalSteps = 0;

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) { n.className = cls; }
    if (text != null) { n.textContent = text; }
    return n;
  }
  function svgIcon(id) {
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('class', 'ic');
    s.setAttribute('aria-hidden', 'true');
    var u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    u.setAttribute('href', '#' + id);
    s.appendChild(u);
    return s;
  }
  function fmt(n) { return n.toLocaleString('it-IT'); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function appUrl() { return new URL('app/', location.href).href.split('#')[0]; }
  function whenVisible(node, cb, threshold) {
    if (!('IntersectionObserver' in window)) { cb(); return; }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { io.disconnect(); cb(); } });
    }, { threshold: threshold || 0.2 });
    io.observe(node);
  }

  /* ---------- Narration, as in the simulator ---------- */
  function chip(text, cls) { return el('span', 'chip ' + cls, text); }
  function moveChip(m) { return chip(m < 0 ? '‹ sinistra' : m > 0 ? 'destra ›' : 'resta ferma', 'chip-move'); }
  /* Describes the rule about to be applied: step number, state, symbol read,
     what it writes, where it moves, the next state. */
  function narrate(host, stepNo, rule, read) {
    host.textContent = '';
    host.classList.remove('halt');
    var parts = [el('span', 'step-no', 'Passo ' + fmt(stepNo)), chip(E.showState(rule.state), 'chip-state'), el('span', null, 'legge'), chip(E.showSymbol(read), 'chip-sym'), el('span', 'arrow', '→')];
    var w = rule.write[0];
    if (w === read) {
      parts.push(el('span', null, read === ' ' ? 'la lascia vuota' : 'lascia'));
      if (read !== ' ') { parts.push(chip(read, 'chip-write')); }
    } else if (w === ' ') {
      parts.push(el('span', null, 'cancella'));
    } else {
      parts.push(el('span', null, 'scrive'));
      parts.push(chip(w, 'chip-write'));
    }
    parts.push(moveChip(rule.move[0]));
    parts.push(el('span', 'arrow', '→'));
    parts.push(chip(E.showState(rule.next), 'chip-state'));
    parts.forEach(function (p) { host.appendChild(p); });
  }

  /* ---------- Nav: background on scroll, and a tape that fills up ---------- */
  function Nav() {
    var nav = $('nav');
    var ptape = $('ptape');
    var N = window.innerWidth < 720 ? 32 : 72;
    var cells = [];
    for (var i = 0; i < N; i++) { cells.push(ptape.appendChild(el('i'))); }
    var lastK = -1;
    var queued = false;
    function update() {
      queued = false;
      var y = window.scrollY;
      nav.classList.toggle('scrolled', y > 8);
      var max = document.documentElement.scrollHeight - window.innerHeight;
      var k = Math.round(clamp(max > 0 ? y / max : 0, 0, 1) * (N - 1));
      if (k === lastK) { return; }
      lastK = k;
      for (var j = 0; j < N; j++) {
        cells[j].className = j === k ? 'hd' : j < k ? 'on' : '';
      }
    }
    window.addEventListener('scroll', function () { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
    update();
  }

  /* ---------- Hero: a binary counter that never stops ----------
     Five quintuples: the number grows to the left of cell 0. Every step
     leaves a row in the history above the tape (a space-time diagram, like
     the Trace view of the simulator), with the path of the head in pink. */
  var COUNTER = [
    '(0, 1, 0, 0, <)',
    '(0, 0, R, 1, >)',
    '(0, -, R, 1, >)',
    '(R, [01], R, [01], >)',
    '(R, -, 0, -, <)'
  ].join('\n');

  function Hero() {
    var hero = document.querySelector('.hero');
    var canvas = $('heroCanvas');
    var box = document.querySelector('.hero-machine');
    var narr = $('heroNarr');
    var countEl = $('heroCount');
    var playBtn = $('heroPlay');
    var ctx = canvas.getContext('2d');
    var prog = E.compile(COUNTER, {});
    var m = new E.Machine(prog.runtime, ['']);
    var LO = -48;
    var HI = 4;
    var SPAN = HI - LO + 1;
    var C0 = 48;
    var C1 = 49;
    var rows = [];
    var MAXROWS = 1400;
    var count = 0;
    var SPEEDS = [{ rate: 4.2, rowH: 15 }, { rate: 26, rowH: 6 }, { rate: 480, rowH: 1.4 }];
    var speed = 0;
    var rowH = SPEEDS[0].rowH;
    var playing = !reduce;
    var visible = true;
    var raf = 0;
    var acc = 0;
    var last = 0;
    var lastText = 0;
    var headFrom = 0;
    var headT = 1;
    var flashPos = null;
    var flashT = 1;
    var W = 0, H = 0, dpr = 1, cellW = 68, cellH = 78, gap = 9, pitch = 77, anchorX = 0, tapeY = 0, radius = 12;
    var glyphFont = '';

    function snapshot() {
      var cells = new Uint8Array(SPAN);
      var t = m.tapes[0];
      for (var p = LO; p <= HI; p++) {
        var c = t.get(p);
        cells[p - LO] = c === C1 ? 2 : c === C0 ? 1 : 0;
      }
      return { cells: cells, head: m.heads[0] };
    }

    function step(animate) {
      var r = m.next();
      if (r < 0) { return; }
      rows.push(snapshot());
      if (rows.length > MAXROWS * 2) { rows = rows.slice(-MAXROWS); }
      var rule = prog.rules[r];
      var from = m.heads[0];
      var read = m.symbolAt(0, from);
      m.apply(r);
      totalSteps++;
      if (rule.state === '0' && rule.write[0] === '1') { count++; }
      if (animate) {
        headFrom = from;
        headT = 0;
        if (rule.write[0] !== read) { flashPos = from; flashT = 0; }
      } else {
        headT = 1;
        flashT = 1;
      }
    }

    function layout() {
      W = hero.clientWidth;
      H = hero.clientHeight;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      cellW = parseFloat(getComputedStyle(hero).getPropertyValue('--cell')) || 68;
      cellH = Math.round(cellW * 1.15);
      gap = Math.round(cellW * 0.13);
      pitch = cellW + gap;
      radius = Math.round(cellW * 0.18);
      tapeY = box.offsetTop + 4;
      anchorX = Math.round(W >= 900 ? W * 0.79 : W - pitch * 2.4);
      glyphFont = '600 ' + Math.round(cellW * 0.42) + 'px "Martian Mono", "Geist Mono", monospace';
    }

    function xOf(p) { return anchorX + p * pitch; }
    function ease(t) { return 1 - Math.pow(1 - t, 3); }

    function rr(x, y, w, h, r) {
      ctx.beginPath();
      if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); } else { ctx.rect(x, y, w, h); }
    }

    function draw(frac) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      var pMin = Math.floor(-anchorX / pitch) - 1;
      var pMax = Math.ceil((W - anchorX) / pitch) + 1;
      var n = rows.length;
      var baseY = tapeY - 12;
      var a, row, i, p, yb;

      // History: one row per step, newest just above the tape.
      var hgt = rowH > 6 ? rowH - 3 : rowH > 2.5 ? rowH - 1 : Math.max(0.8, rowH - 0.3);
      var round = rowH >= 9;
      for (a = 0; a < n; a++) {
        yb = baseY - (a + frac) * rowH;
        if (yb < 0) { break; }
        row = rows[n - 1 - a];
        var alpha = Math.pow(yb / baseY, 1.25);
        for (i = 0; i < SPAN; i++) {
          var v = row.cells[i];
          if (!v) { continue; }
          p = i + LO;
          if (p < pMin || p > pMax) { continue; }
          ctx.fillStyle = v === 2 ? 'rgba(46,242,160,' + (0.6 * alpha).toFixed(3) + ')' : 'rgba(46,242,160,' + (0.09 * alpha).toFixed(3) + ')';
          if (round) { rr(xOf(p), yb - hgt, cellW, hgt, 3); ctx.fill(); } else { ctx.fillRect(xOf(p), yb - hgt, cellW, hgt); }
        }
      }

      // Path of the head through the history.
      var hx = xOf(headFrom) + (xOf(m.heads[0]) - xOf(headFrom)) * ease(headT) + cellW / 2;
      if (n > 1) {
        var grad = ctx.createLinearGradient(0, tapeY, 0, 0);
        grad.addColorStop(0, 'rgba(255,77,148,0.95)');
        grad.addColorStop(0.7, 'rgba(255,77,148,0.25)');
        grad.addColorStop(1, 'rgba(255,77,148,0)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = speed === 2 ? 1.2 : 2;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(hx, tapeY);
        for (a = 0; a < n; a++) {
          var yc = baseY - (a + frac) * rowH - rowH / 2;
          row = rows[n - 1 - a];
          ctx.lineTo(xOf(row.head) + cellW / 2, yc);
          if (yc < -rowH) { break; }
        }
        ctx.stroke();
      }

      // The tape, with big cells.
      var t = m.tapes[0];
      ctx.font = glyphFont;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (p = pMin; p <= pMax; p++) {
        var x = xOf(p);
        var c = t.get(p);
        rr(x, tapeY, cellW, cellH, radius);
        ctx.fillStyle = '#0B1712';
        ctx.fill();
        ctx.strokeStyle = 'rgba(150,255,205,0.13)';
        ctx.lineWidth = 1;
        ctx.stroke();
        if (flashPos === p && flashT < 1) {
          rr(x, tapeY, cellW, cellH, radius);
          ctx.fillStyle = 'rgba(255,77,148,' + (0.55 * (1 - flashT)).toFixed(3) + ')';
          ctx.fill();
        }
        if (c === E.BLANK_CODE) {
          ctx.fillStyle = 'rgba(150,255,205,0.16)';
          ctx.beginPath();
          ctx.arc(x + cellW / 2, tapeY + cellH / 2, 2.2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = '#F2FFF8';
          ctx.fillText(String.fromCharCode(c), x + cellW / 2, tapeY + cellH / 2 + 1);
        }
      }

      // The head.
      var hxl = hx - cellW / 2;
      ctx.save();
      ctx.shadowColor = 'rgba(46,242,160,0.75)';
      ctx.shadowBlur = 26;
      rr(hxl - 4, tapeY - 4, cellW + 8, cellH + 8, radius + 3);
      ctx.strokeStyle = '#2EF2A0';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
      rr(hxl - 4, tapeY - 4, cellW + 8, cellH + 8, radius + 3);
      ctx.fillStyle = 'rgba(46,242,160,0.07)';
      ctx.fill();
    }

    function updateText() {
      var r = m.next();
      if (r >= 0) { narrate(narr, m.steps + 1, prog.rules[r], m.symbolAt(0, m.heads[0])); }
      countEl.innerHTML = '';
      countEl.appendChild(document.createTextNode('ha contato fino a '));
      countEl.appendChild(el('em', null, fmt(count)));
      countEl.appendChild(document.createTextNode(' · '));
      countEl.appendChild(el('b', null, count.toString(2)));
    }

    function running() { return playing && visible && !document.hidden; }
    function kick() {
      if (running() && !raf) { last = 0; raf = requestAnimationFrame(frame); }
    }
    function frame(now) {
      raf = 0;
      if (!running()) { return; }
      var dt = last ? Math.min(80, now - last) : 16;
      last = now;
      var sp = SPEEDS[speed];
      rowH += (sp.rowH - rowH) * Math.min(1, dt / 260);
      var interval = 1000 / sp.rate;
      acc += dt;
      var did = 0;
      while (acc >= interval && did < 60) { acc -= interval; step(true); did++; }
      if (did >= 60) { acc = 0; }
      headT = Math.min(1, headT + dt / Math.min(230, interval * 0.85));
      flashT = Math.min(1, flashT + dt / 420);
      draw(acc / interval);
      if (did && now - lastText > 90) { lastText = now; updateText(); }
      raf = requestAnimationFrame(frame);
    }

    function setPlaying(on) {
      playing = on;
      playBtn.setAttribute('aria-label', on ? 'Metti in pausa la macchina' : 'Fai ripartire la macchina');
      playBtn.querySelector('use').setAttribute('href', on ? '#i-pause' : '#i-play');
      if (on) { kick(); }
    }
    playBtn.addEventListener('click', function () { setPlaying(!playing); });
    document.querySelectorAll('.hero .seg button').forEach(function (b) {
      b.addEventListener('click', function () {
        speed = Number(b.dataset.speed);
        document.querySelectorAll('.hero .seg button').forEach(function (o) { o.setAttribute('aria-pressed', String(o === b)); });
        acc = 0;
        if (!playing) { setPlaying(true); }
      });
    });

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        kick();
      }).observe(hero);
    }
    document.addEventListener('visibilitychange', kick);
    var redraw = function () { layout(); draw(0); };
    if ('ResizeObserver' in window) { new ResizeObserver(redraw).observe(hero); } else { window.addEventListener('resize', redraw); }

    // Start with some history already on screen.
    for (var i = 0; i < 90; i++) { step(false); }
    totalSteps = 0;
    layout();
    draw(0);
    updateText();
    setPlaying(playing);
    if (document.fonts && document.fonts.load) {
      document.fonts.load('600 30px "Martian Mono"').then(function () { layout(); draw(0); });
    }
  }

  /* ---------- Anatomy of a quintuple, driven by the scroll ---------- */
  function Anatomy() {
    var sec = $('quintupla');
    var quint = $('quint');
    var mini = $('mini');
    var caps = Array.prototype.slice.call($('captions').children);
    var dots = Array.prototype.slice.call($('anDots').children);
    var parts = Array.prototype.slice.call(quint.querySelectorAll('.qx'));
    var K = caps.length;
    var cur = -1;
    function set(k) {
      if (k === cur) { return; }
      cur = k;
      parts.forEach(function (p) {
        var i = Number(p.dataset.k);
        p.classList.toggle('on', i <= k);
        p.classList.toggle('cur', i === k);
      });
      quint.classList.toggle('all', k === K - 1);
      mini.classList.toggle('lit', k === 1 || k === 3);
      mini.classList.toggle('reading', k === 2);
      mini.classList.toggle('st1', k >= 3);
      mini.classList.toggle('written', k >= 4);
      mini.classList.toggle('moved', k >= 5);
      caps.forEach(function (c, i) { c.classList.toggle('on', i === k); });
      dots.forEach(function (d, i) { d.classList.toggle('on', i === k); });
    }
    var queued = false;
    function update() {
      queued = false;
      var r = sec.getBoundingClientRect();
      var total = sec.offsetHeight - window.innerHeight;
      var p = total > 0 ? clamp(-r.top / total, 0, 0.9999) : 0;
      set(Math.floor(p * K));
    }
    window.addEventListener('scroll', function () { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
    window.addEventListener('resize', update);
    update();
  }

  /* ---------- Playground: the examples of the simulator ---------- */
  function Playground() {
    var ids = ['incremento', 'palindromo', 'cesare', 'ordina', 'castoro'];
    var list = ids.map(function (id) { return TMS.examples.find(function (x) { return x.id === id; }); }).filter(Boolean);
    var pg = $('pg');
    var chips = $('pgChips');
    var lines = $('pgLines');
    var input = $('pgInput');
    var strip = $('pgStrip');
    var stateEl = $('pgState');
    var narr = $('pgNarr');
    var bar = $('pgBar');
    var stepsEl = $('pgSteps');
    var playBtn = $('pgPlay');
    var openA = $('pgOpen');
    var cur = null;
    var program = null;
    var run = null;
    var step = 0;
    var lo = 0;
    var cells = [];
    var lineEls = [];
    var curLine = null;
    var timer = 0;
    var playing = false;
    var inputTimer = 0;
    var DELAY = 360;

    var buttons = list.map(function (ex, i) {
      var b = el('button');
      b.type = 'button';
      b.setAttribute('aria-pressed', 'false');
      b.appendChild(document.createTextNode(ex.title));
      b.appendChild(el('small', null, ex.tag));
      b.addEventListener('click', function () { select(i); });
      chips.appendChild(b);
      return b;
    });

    function renderCode() {
      var src = cur.code.replace(/\n$/, '');
      var cls = new Array(src.length);
      var kinds = ['k-state', 'k-sym', 'k-state', 'k-sym', 'k-move'];
      program.sourceRules.forEach(function (sr) {
        var i;
        for (i = sr.from; i < sr.to && i < src.length; i++) { cls[i] = 'k-punct'; }
        sr.spans.forEach(function (sp) {
          var k = kinds[sp.type] || 'k-sym';
          if (/^[[{]/.test(sp.text)) { k = 'k-class'; }
          else if (sp.text === '-' && (sp.type === 1 || sp.type === 3)) { k = 'k-blank'; }
          for (i = sp.from; i < sp.to; i++) { cls[i] = k; }
        });
      });
      (program.comments || []).forEach(function (c) {
        for (var i = c.from; i < c.to && i < src.length; i++) { cls[i] = 'k-com'; }
      });
      lines.textContent = '';
      lineEls = [];
      var li = el('li');
      var code = el('span');
      var run_ = null;
      var runCls = null;
      function flush() {
        if (run_ == null) { return; }
        code.appendChild(runCls ? el('span', runCls, run_) : document.createTextNode(run_));
        run_ = null;
      }
      for (var i = 0; i <= src.length; i++) {
        var ch = src.charAt(i);
        if (i === src.length || ch === '\n') {
          flush();
          if (!code.firstChild) { code.appendChild(document.createTextNode(' ')); }
          li.appendChild(code);
          lines.appendChild(li);
          lineEls.push(li);
          li = el('li');
          code = el('span');
          continue;
        }
        var c = cls[i] || null;
        if (run_ != null && c === runCls) { run_ += ch; } else { flush(); run_ = ch; runCls = c; }
      }
      curLine = null;
    }

    function select(i) {
      cur = list[i];
      buttons.forEach(function (b, j) { b.setAttribute('aria-pressed', String(j === i)); });
      $('pgFile').textContent = cur.title;
      $('pgDesc').textContent = cur.description;
      input.value = cur.tape || '';
      input.placeholder = 'Nastro vuoto: scrivi l\'ingresso';
      program = E.compile(cur.code, {});
      $('pgStats').textContent = program.active.length + ' regole · ' + program.states.length + ' stati';
      renderCode();
      restart();
    }

    function restart() {
      pause();
      run = new E.Run(program, [input.value], { limit: 20000 });
      var t = run.front.tapes[0];
      var len = run.inputs[0].length;
      lo = Math.min(0, t.lo) - 8;
      var hi = Math.max(len - 1, t.hi, 0) + 8;
      strip.textContent = '';
      cells = [];
      for (var p = lo; p <= hi; p++) {
        var c = el('span', 'pc blank');
        c.dataset.v = ' ';
        strip.appendChild(c);
        cells.push(c);
      }
      show(0, false);
      updateLink();
    }

    function show(s, animate) {
      step = run.seek(s);
      var v = run.view;
      for (var i = 0; i < cells.length; i++) {
        var ch = v.symbolAt(0, lo + i);
        var c = cells[i];
        if (c.dataset.v !== ch) {
          c.dataset.v = ch;
          c.textContent = ch === ' ' ? '' : ch;
          c.classList.toggle('blank', ch === ' ');
          if (animate) { c.classList.remove('w'); void c.offsetWidth; c.classList.add('w'); }
        }
      }
      var h = v.heads[0];
      var pitch = cells.length > 1 ? cells[1].offsetLeft - cells[0].offsetLeft : 65;
      var cw = cells[0] ? cells[0].offsetWidth : 58;
      strip.style.transition = animate ? '' : 'none';
      strip.style.transform = 'translateX(' + (-(h - lo) * pitch - cw / 2) + 'px)';
      if (!animate) { void strip.offsetWidth; strip.style.transition = ''; }
      stateEl.textContent = E.showState(v.stateName());

      var r = run.ruleAt(step);
      var halted = r < 0;
      pg.classList.toggle('halted', halted);
      var line = halted ? null : lineEls[program.rules[r].line];
      if (line !== curLine) {
        if (curLine) { curLine.classList.remove('cur'); }
        curLine = line;
        if (line) {
          line.classList.add('cur');
          var top = line.offsetTop;
          if (top < lines.scrollTop + 8 || top + line.offsetHeight > lines.scrollTop + lines.clientHeight - 8) {
            lines.scrollTop = top - lines.clientHeight / 2;
          }
        }
      }
      if (!halted) {
        narrate(narr, step + 1, program.rules[r], v.symbolAt(0, h));
      } else {
        narr.textContent = '';
        narr.classList.add('halt');
        if (run.halted) {
          var out = v.tapes[0].output().text;
          narr.appendChild(el('span', null, 'La macchina si ferma: nello stato'));
          narr.appendChild(chip(E.showState(v.stateName()), 'chip-state'));
          narr.appendChild(el('span', null, 'non c\'è una regola per'));
          narr.appendChild(chip(E.showSymbol(v.symbolAt(0, h)), 'chip-sym'));
          narr.appendChild(el('span', 'arrow', '·'));
          narr.appendChild(el('span', null, 'Sul nastro:'));
          narr.appendChild(chip(out === '' ? 'vuoto' : out, 'chip-write'));
        } else {
          narr.appendChild(el('span', null, 'Dopo ' + fmt(run.length) + ' passi la macchina non si è ancora fermata.'));
        }
      }
      bar.style.width = (run.length ? step / run.length * 100 : 100) + '%';
      stepsEl.textContent = fmt(step) + ' / ' + fmt(run.length) + ' passi';
    }

    function tick() {
      timer = 0;
      if (!playing) { return; }
      if (step >= run.length) { pause(); return; }
      show(step + 1, true);
      totalSteps++;
      timer = setTimeout(tick, DELAY);
    }
    function play() {
      if (step >= run.length) { show(0, false); }
      playing = true;
      playBtn.setAttribute('aria-label', 'Pausa');
      playBtn.querySelector('use').setAttribute('href', '#i-pause');
      clearTimeout(timer);
      timer = setTimeout(tick, 220);
    }
    function pause() {
      playing = false;
      clearTimeout(timer);
      timer = 0;
      playBtn.setAttribute('aria-label', 'Esegui');
      playBtn.querySelector('use').setAttribute('href', '#i-play');
    }

    function updateLink() {
      var data = {
        name: cur.title,
        code: cur.code,
        inputs: [input.value],
        tests: cur.expected != null ? [{ input: cur.tape, expected: cur.expected }] : []
      };
      TMS.share.encode(data).then(function (token) { openA.href = appUrl() + '#p=' + token; }).catch(function () { openA.href = appUrl(); });
    }

    playBtn.addEventListener('click', function () { if (playing) { pause(); } else { play(); } });
    $('pgStep').addEventListener('click', function () {
      pause();
      if (step < run.length) { show(step + 1, true); totalSteps++; }
    });
    $('pgReset').addEventListener('click', function () { pause(); show(0, false); });
    input.addEventListener('input', function () {
      clearTimeout(inputTimer);
      inputTimer = setTimeout(restart, 260);
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); clearTimeout(inputTimer); restart(); play(); }
    });
    window.addEventListener('resize', function () { if (run) { show(step, false); } });

    select(0);
    if (!reduce) { whenVisible(pg, function () { if (step === 0 && !playing) { play(); } }, 0.45); }
  }

  /* ---------- Three views ---------- */
  function Views() {
    var tabs = [0, 1, 2].map(function (i) { return $('vt' + i); });
    var panels = [0, 1, 2].map(function (i) { return $('vp' + i); });
    function select(i, focus) {
      tabs.forEach(function (t, j) {
        t.setAttribute('aria-selected', String(i === j));
        t.tabIndex = i === j ? 0 : -1;
        panels[j].hidden = i !== j;
        panels[j].classList.toggle('is-active', i === j);
      });
      if (focus) { tabs[i].focus(); }
    }
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { select(i); });
      t.addEventListener('keydown', function (e) {
        var k = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
        if (k == null) { return; }
        e.preventDefault();
        select((k + tabs.length) % tabs.length, true);
      });
    });
  }

  /* ---------- Numbers that count up ---------- */
  function Stats() {
    var nums = Array.prototype.slice.call(document.querySelectorAll('[data-count]'));
    if (!nums.length || reduce) { return; }
    whenVisible(nums[0].closest('.stats'), function () {
      var t0 = performance.now();
      var D = 1500;
      nums.forEach(function (n) { n.textContent = '0'; });
      (function f(now) {
        var k = clamp((now - t0) / D, 0, 1);
        var e = 1 - Math.pow(1 - k, 4);
        nums.forEach(function (n) { n.textContent = String(Math.round(Number(n.dataset.count) * e)); });
        if (k < 1) { requestAnimationFrame(f); }
      })(t0);
    }, 0.3);
  }

  /* ---------- Exercise: the test cases of "Somma binaria" ---------- */
  function Exercise() {
    var ex = TMS.exercises && TMS.exercises.byId('somma-binaria');
    var host = $('exList');
    var sum = $('exSum');
    if (!ex) { return; }
    var tests = ex.tests.slice(0, 6);
    var items = tests.map(function (t) {
      var li = el('li');
      li.appendChild(el('span', null, t.input));
      li.appendChild(el('span', 'ar', '→'));
      li.appendChild(el('span', null, t.expected));
      var st = el('span', 'st');
      st.appendChild(svgIcon('i-check'));
      li.appendChild(st);
      host.appendChild(li);
      return li;
    });
    sum.textContent = 'Premi Verifica';
    function done() {
      sum.classList.add('done');
      sum.textContent = 'Tutti i casi superati: esercizio risolto';
    }
    if (reduce) { items.forEach(function (li) { li.classList.add('ok'); }); done(); return; }
    whenVisible(host, function () {
      var i = 0;
      sum.textContent = 'Verifica in corso…';
      (function next() {
        if (i >= items.length) { done(); return; }
        items[i++].classList.add('ok');
        sum.textContent = 'Verifica in corso… ' + i + ' / ' + items.length;
        setTimeout(next, 420);
      })();
    }, 0.5);
  }

  /* ---------- A real error message from the engine ---------- */
  function ErrorDemo() {
    var host = $('errDemo');
    var bad = '(0, A, 1, B)';
    var e = E.compile(bad, {}).errors[0];
    if (!e) { return; }
    var line = el('div', 'err-line');
    line.appendChild(el('span', 'ln', '1'));
    var code = el('span');
    code.appendChild(document.createTextNode(bad.slice(0, e.from)));
    code.appendChild(el('span', 'bad', bad.slice(e.from, e.to)));
    code.appendChild(document.createTextNode(bad.slice(e.to)));
    line.appendChild(code);
    var msg = el('div', 'err-msg');
    msg.appendChild(el('b', null, e.title));
    msg.appendChild(el('p', null, e.hint));
    host.appendChild(line);
    host.appendChild(msg);
  }

  /* ---------- QR code with a real link to the binary increment ---------- */
  function Qr() {
    var a = $('qr');
    var ex = TMS.examples.find(function (x) { return x.id === 'incremento'; });
    if (!ex || !TMS.share) { return; }
    TMS.share.encode({ name: ex.title, code: ex.code, inputs: [ex.tape], tests: [{ input: ex.tape, expected: ex.expected }] }).then(function (token) {
      var url = appUrl() + '#p=' + token;
      a.href = url;
      var svg = TMS.share.qrSvg(url);
      if (svg) { a.innerHTML = svg; } else { a.hidden = true; }
    }).catch(function () { a.hidden = true; });
  }

  /* ---------- Steps counter at the end of the page ---------- */
  function StepsTotal() {
    var host = $('stepsTotal');
    var shown = -1;
    setInterval(function () {
      if (totalSteps === shown || totalSteps === 0) { return; }
      shown = totalSteps;
      host.textContent = '';
      host.appendChild(document.createTextNode('Mentre eri qui, le macchine di questa pagina hanno fatto '));
      host.appendChild(el('b', null, fmt(totalSteps)));
      host.appendChild(document.createTextNode(totalSteps === 1 ? ' passo.' : ' passi.'));
    }, 500);
  }

  /* ---------- Reveal on scroll and spotlight on tiles ---------- */
  function Reveal() {
    var nodes = Array.prototype.slice.call(document.querySelectorAll('[data-reveal], .shot-stage'));
    if (!('IntersectionObserver' in window)) { nodes.forEach(function (n) { n.classList.add('in'); }); return; }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    nodes.forEach(function (n) { io.observe(n); });
    document.querySelectorAll('.tile').forEach(function (t) {
      t.addEventListener('pointermove', function (e) {
        var r = t.getBoundingClientRect();
        t.style.setProperty('--mx', (e.clientX - r.left) + 'px');
        t.style.setProperty('--my', (e.clientY - r.top) + 'px');
      });
    });
  }

  function safe(fn) {
    try { fn(); } catch (e) { if (window.console) { console.error(e); } }
  }
  safe(Nav);
  safe(Reveal);
  safe(Hero);
  safe(Anatomy);
  safe(Playground);
  safe(Views);
  safe(Stats);
  safe(Exercise);
  safe(ErrorDemo);
  safe(Qr);
  safe(StepsTotal);
})();
