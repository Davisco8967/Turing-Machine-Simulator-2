/* TMS2 engine: parser and simulator for Turing machines written as quintuples.

   The syntax and the behaviour follow JSTMSimulator (turingsimulator.net),
   the simulator used in Italian schools and in the Turing machine contests:
   the same program gives the same result, step by step. On top of that TMS2
   records every step (so the machine can go backwards), reports every error
   with an explanation, and accepts machines with more than one tape.

   Compatible syntax, in short:
   - (state, read, new state, write, move), one or more per line;
   - the machine starts in state 0 with the head on the first input cell;
   - "-" is the empty cell, moves are < > and - (stay);
   - lines (or the rest of a line, between rules) starting with # are comments;
   - letters are case-insensitive (everything is converted to upper case);
   - \x escapes a special character: \, \( \) \- \# \[ ...;
   - character classes [ABC] {ABC}, ranges A..Z, negation [^...]: classes of
     the same kind in a rule are paired element by element;
   - when two rules have the same state and symbol, the last one wins;
   - the machine stops when no rule matches.

   Extension: (state, r1, r2, new state, w1, w2, m1, m2) drives two tapes,
   and so on (2 + 3k parts for k tapes). */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) { module.exports = api; }
  else { root.TMS = root.TMS || {}; root.TMS.engine = api; }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Texts in the language of the page (i18n.js); in Node they stay in Italian.
  var T = (typeof self !== 'undefined' && self.TMS && self.TMS.T) || function (s) {
    for (var i = 1; i < arguments.length; i++) { s = s.split('{' + (i - 1) + '}').join(String(arguments[i])); }
    return s;
  };

  /* Character order used by ranges (A..Z) and negated classes ([^...]):
     copied verbatim from the official simulator, quirks included. */
  var ALPHABET = '!"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^-{|}';
  var ALPHABET_CS = (function () {
    var s = '';
    for (var c = 33; c < 127; c++) { s += String.fromCharCode(c); }
    return s;
  }());
  var BLANK = ' ';
  var BLANK_CODE = 32;
  var INITIAL_STATE = '0';
  var MAX_TAPES = 6;
  var MOVE_VALUE = { '<': -1, '>': 1, ' ': 0 };

  var PART_NAMES = [T('lo stato di partenza'), T('il simbolo da leggere'), T('il nuovo stato'), T('il simbolo da scrivere'), T('il movimento')];

  var MESSAGES = {
    EXPECTED_COMMA: [T('Manca la «,» fra le parti della quintupla'), T('Una quintupla ha 5 parti separate da virgole: (stato, simbolo letto, nuovo stato, simbolo scritto, movimento). Per usare , ( ) come simboli scrivili così: \\, \\( \\)')],
    EXPECTED_END_OF_RULE: [T('Manca la «)» che chiude la quintupla'), T('Ogni quintupla si chiude con «)» sulla stessa riga, subito dopo il movimento.')],
    EMPTY_0: [T('Manca lo stato di partenza'), T('È la prima parte della quintupla: per esempio 0 in (0, 1, 1, 0, >).')],
    EMPTY_1: [T('Manca il simbolo da leggere'), T('È la seconda parte della quintupla. Per indicare la cella vuota scrivi -')],
    EMPTY_2: [T('Manca il nuovo stato'), T('È la terza parte: lo stato in cui passa la macchina dopo il passo.')],
    EMPTY_3: [T('Manca il simbolo da scrivere'), T('È la quarta parte. Per svuotare la cella scrivi -')],
    EMPTY_4: [T('Manca il movimento'), T('L\'ultima parte è il movimento: < (sinistra), > (destra) oppure - (resta ferma).')],
    WRONG_MOVEMENT: [T('Movimento non valido'), T('Il movimento può essere solo < (sinistra), > (destra) oppure - (resta ferma).')],
    EMPTY_CLASS: [T('Classe di caratteri vuota'), T('Fra le parentesi della classe deve esserci almeno un simbolo, ad esempio [01].')],
    CLASS_LENGTH: [T('Classi di caratteri di lunghezza diversa'), T('Le classi dello stesso tipo, [ ] oppure { }, si abbinano carattere per carattere: devono avere lo stesso numero di simboli. Per combinare tutte le coppie usa un tipo diverso.')],
    CLASS_OPEN: [T('Classe di caratteri non chiusa'), T('Chiudi la classe con la parentesi giusta: [ ... ] oppure { ... }.')],
    BAD_CLASS: [T('Classe di caratteri scritta male'), T('Nei simboli la classe occupa tutta la parte, ad esempio [ABC]; negli stati può avere un prefisso e un suffisso, ad esempio Q[123]. Il ^ va subito dopo la parentesi.')],
    UNEXPECTED: [T('Testo fuori da una quintupla'), T('Su ogni riga puoi scrivere quintuple fra parentesi ( ... ) e commenti che iniziano con #.')],
    TAPES_MISMATCH: [T('Numero di nastri diverso'), T('Tutte le regole devono usare lo stesso numero di nastri.')],
    TOO_MANY_TAPES: [T('Troppi nastri'), T('TMS2 gestisce al massimo {0} nastri.', MAX_TAPES)]
  };

  function ParseError(code, from, to, extra) {
    this.code = code;
    this.from = from;
    this.to = to;
    this.extra = extra || null;
  }

  /* Index of srch not preceded by a backslash (same heuristic as the
     official simulator: it looks at most three characters back). */
  function unescapedIndexOf(input, srch, startidx) {
    var output = (typeof startidx === 'undefined' ? 0 : startidx) - 1;
    do {
      output = input.indexOf(srch, output + 1);
    } while (input.charAt(output - 1) === '\\' && ((input.charAt(output - 2) !== '\\') || (input.charAt(output - 3) === '\\')));
    return output;
  }

  /* Upper case without changing the length, so that offsets still point
     into the text the user typed. */
  function upperSameLength(text) {
    var up = text.toUpperCase();
    if (up.length === text.length) { return up; }
    var out = '';
    for (var i = 0; i < text.length; i++) {
      var c = text.charAt(i);
      var cu = c.toUpperCase();
      out += cu.length === 1 ? cu : c;
    }
    return out;
  }

  function normalizeTapeText(text, caseSensitive) {
    var s = String(text == null ? '' : text).replace(/\r\n?|\n/g, ' ');
    return caseSensitive ? s : upperSameLength(s);
  }

  /* Number of comma-separated parts of the rule that starts at the
     beginning of rest (just after "("), or -1 if it is not closed on the
     same line. */
  function countParts(rest) {
    var close = unescapedIndexOf(rest, ')');
    var nl = rest.indexOf('\n');
    if (close === -1 || (nl !== -1 && nl < close)) { return -1; }
    var seg = rest.substring(0, close);
    if (unescapedIndexOf(seg, '(') !== -1) { return -1; }
    var count = 1;
    var i = -1;
    while ((i = unescapedIndexOf(seg, ',', i + 1)) !== -1) { count++; }
    return count;
  }

  function compile(source, options) {
    options = options || {};
    var caseSensitive = !!options.caseSensitive;
    var alphabet = caseSensitive ? ALPHABET_CS : ALPHABET;
    var text = String(source == null ? '' : source).replace(/\r\n?/g, '\n');
    var full = (caseSensitive ? text : upperSameLength(text)).replace(/\t/g, ' ');
    var n = full.length;
    var input = full;
    var line = 0;

    var errors = [];
    var warnings = [];
    var rules = [];
    var sourceRules = [];
    var comments = [];
    var keyToRule = new Map();
    var overrideSeen = Object.create(null);
    var tapes = 0;
    var currentSpans = null;
    var currentLine = 0;

    var lineStarts = [0];
    for (var li = 0; li < n; li++) { if (full.charCodeAt(li) === 10) { lineStarts.push(li + 1); } }
    function lineOf(offset) {
      var lo = 0;
      var hi = lineStarts.length - 1;
      while (lo < hi) {
        var mid = (lo + hi + 1) >> 1;
        if (lineStarts[mid] <= offset) { lo = mid; } else { hi = mid - 1; }
      }
      return lo;
    }
    function lineEndOf(offset) {
      var nl = full.indexOf('\n', offset);
      return nl === -1 ? n : nl;
    }
    function at() { return n - input.length; }

    function warn(kind, lineNo, from, to, title, hint, extra) {
      warnings.push({ severity: kind === 'info' ? 'info' : 'warning', code: extra && extra.code || kind, line: lineNo, from: from, to: to, title: title, hint: hint || '' });
    }

    function normalizestate(part, span) {
      var outx = '';
      while (part.length) {
        if (part.charAt(0) === '\\') {
          if (part.length < 2) { throw new ParseError('EXPECTED_COMMA', span.from, span.to); }
          outx += part.charAt(1);
          part = part.substr(2);
        } else if (part.charAt(0) === '-') {
          outx += ' ';
          part = part.substr(1);
        } else {
          outx += part.charAt(0);
          part = part.substr(1);
        }
      }
      return outx;
    }

    function parsegroup(grpid, grplength, group, prefix, suffix, span) {
      var outarray = [];
      var reversematch = false;
      prefix = normalizestate(prefix, span);
      suffix = normalizestate(suffix, span);
      var prefix2 = prefix;
      var suffix2 = suffix;
      if (group.charAt(0) === '^') {
        reversematch = true;
        group = group.substring(1);
        prefix = suffix = '';
        if (grpid === 3) { grpid = 2; }
      }
      while (group.length) {
        if (group.charAt(0) === '\\' && !(group.substr(2, 2) === '..' && group.charAt(group.charAt(4) === '\\' ? 5 : 4) !== '')) {
          outarray.push(prefix + group.charAt(1) + suffix);
          group = group.substring(2);
        } else if (group.charAt(0) === '-') {
          outarray.push(prefix + ' ' + suffix);
          group = group.substring(1);
        } else if (group.charAt(0) === '\\' ? (group.substr(2, 2) === '..' && group.charAt(group.charAt(4) === '\\' ? 5 : 4) !== '') : (group.substr(1, 2) === '..' && group.charAt(group.charAt(3) === '\\' ? 4 : 3) !== '')) {
          var startchar = group.charAt(0);
          if (startchar === '\\') {
            startchar = group.charAt(1);
            group = group.substring(1);
          }
          var stopchar = group.charAt(3);
          if (stopchar === '\\') {
            stopchar = group.charAt(4);
            group = group.substring(5);
          } else {
            group = group.substring(4);
          }
          var i = alphabet.indexOf(startchar);
          var j = alphabet.indexOf(stopchar);
          if (i <= j) {
            for (; i <= j; i++) { outarray.push(prefix + alphabet.charAt(i) + suffix); }
          } else {
            warn('warning', currentLine, span.from, span.to, T('Intervallo al contrario'),
              T('Il simulatore della scuola non accetta intervalli decrescenti come «{0}»: scrivi i caratteri per esteso, per esempio 9876543210 invece di 9..0.', startchar + '..' + stopchar), { code: 'DESC_RANGE' });
            for (; i >= j; i--) { outarray.push(prefix + alphabet.charAt(i) + suffix); }
          }
        } else {
          outarray.push(prefix + group.charAt(0) + suffix);
          group = group.substring(1);
        }
      }
      if (reversematch) {
        var newoutarray = [];
        for (var k = 0; k < alphabet.length; k++) {
          if (outarray.indexOf(alphabet.charAt(k)) === -1) { newoutarray.push(prefix2 + alphabet.charAt(k) + suffix2); }
        }
        if (outarray.indexOf(' ') === -1) { newoutarray.push(prefix2 + ' ' + suffix2); }
        outarray = newoutarray;
      }
      if (outarray.length === 1) { grpid = 3; }
      if (outarray.length < 1) {
        throw new ParseError('EMPTY_CLASS', span.from, span.to);
      } else if (grplength[grpid] && grplength[grpid] !== outarray.length) {
        throw new ParseError('CLASS_LENGTH', span.from, span.to, { expected: grplength[grpid], found: outarray.length });
      }
      grplength[grpid] = outarray.length;
      outarray.unshift(grpid);
      return outarray;
    }

    /* One part of the rule, up to the next "," (or ")" for the last part). */
    function getpart(grplength, currtype, isLast) {
      var base = at();
      var openpIdx = unescapedIndexOf(input, '(');
      var commaIdx;
      var closeIdx;
      var commaError;
      if (isLast) {
        commaIdx = unescapedIndexOf(input, ')');
        closeIdx = -1;
        commaError = 'EXPECTED_END_OF_RULE';
      } else {
        commaIdx = unescapedIndexOf(input, ',');
        closeIdx = unescapedIndexOf(input, ')');
        commaError = 'EXPECTED_COMMA';
      }
      var nlineIdx = input.indexOf('\n');
      var lineEnd = nlineIdx === -1 ? n : base + nlineIdx;
      if (openpIdx !== -1 && openpIdx < commaIdx) {
        throw new ParseError(commaError, base + openpIdx, base + openpIdx + 1, { type: currtype });
      } else if (closeIdx !== -1 && closeIdx < commaIdx) {
        throw new ParseError(commaError, base + closeIdx, base + closeIdx + 1, { type: currtype });
      } else if (nlineIdx !== -1 && nlineIdx < commaIdx) {
        throw new ParseError(commaError, base, lineEnd, { type: currtype });
      }
      var raw = input.substring(0, commaIdx);
      var leftTrimmed = raw.replace(new RegExp('^\\s\\s*'), '');
      var part = leftTrimmed.replace(new RegExp('\\s\\s*$'), '');
      var from = base + (raw.length - leftTrimmed.length);
      var span = { from: from, to: from + part.length, type: currtype, text: part };
      input = input.substring(commaIdx + 1);
      if (part === '') {
        if (commaIdx === -1) {
          throw new ParseError('EMPTY_' + currtype, base, lineEnd, { type: currtype, missingSeparator: true });
        }
        throw new ParseError('EMPTY_' + currtype, base + commaIdx, base + commaIdx + 1, { type: currtype });
      }
      currentSpans.push(span);
      var open1Idx = unescapedIndexOf(part, '[');
      var clos1Idx = unescapedIndexOf(part, ']');
      var open2Idx = unescapedIndexOf(part, '{');
      var clos2Idx = unescapedIndexOf(part, '}');
      var caretIdx = unescapedIndexOf(part, '^');
      var isState = currtype === 0 || currtype === 2;
      if (open1Idx !== -1) {
        if (clos1Idx === -1) { throw new ParseError('CLASS_OPEN', span.from, span.to); }
        if (open2Idx !== -1 || clos2Idx !== -1) { throw new ParseError('BAD_CLASS', span.from, span.to); }
        if (caretIdx !== -1 && caretIdx !== open1Idx + 1) { throw new ParseError('BAD_CLASS', span.from, span.to); }
        if (!isState && ((open1Idx !== 0) || (clos1Idx !== part.length - 1))) { throw new ParseError('BAD_CLASS', span.from, span.to); }
        if (isState && unescapedIndexOf(part, '[', open1Idx + 1) !== -1) { throw new ParseError('BAD_CLASS', span.from, span.to); }
        if (isState && unescapedIndexOf(part, ']', clos1Idx + 1) !== -1) { throw new ParseError('BAD_CLASS', span.from, span.to); }
        span.group = 0;
        return parsegroup(0, grplength, part.substring(open1Idx + 1, clos1Idx), part.substring(0, open1Idx), part.substring(clos1Idx + 1), span);
      } else if (open2Idx !== -1) {
        if (clos2Idx === -1) { throw new ParseError('CLASS_OPEN', span.from, span.to); }
        if (open1Idx !== -1 || clos1Idx !== -1) { throw new ParseError('BAD_CLASS', span.from, span.to); }
        if (caretIdx !== -1 && caretIdx !== open2Idx + 1) { throw new ParseError('BAD_CLASS', span.from, span.to); }
        if (!isState && ((open2Idx !== 0) || (clos2Idx !== part.length - 1))) { throw new ParseError('BAD_CLASS', span.from, span.to); }
        if (isState && unescapedIndexOf(part, '{', open2Idx + 1) !== -1) { throw new ParseError('BAD_CLASS', span.from, span.to); }
        if (isState && unescapedIndexOf(part, '}', clos2Idx + 1) !== -1) { throw new ParseError('BAD_CLASS', span.from, span.to); }
        span.group = 1;
        return parsegroup(1, grplength, part.substring(open2Idx + 1, clos2Idx), part.substring(0, open2Idx), part.substring(clos2Idx + 1), span);
      }
      if (!isState) {
        if (part.length > 1) { span.group = 2; }
        return parsegroup((part.length > 1 ? 2 : 3), grplength, part, '', '', span);
      }
      if (part.charAt(part.length - 1) === '\\' && part.charAt(part.length - 2) !== '\\') {
        throw new ParseError('EXPECTED_COMMA', span.from, span.to);
      }
      return normalizestate(part, span);
    }

    function addrule(lineNo, F, k, src, spans) {
      var a;
      for (a = 0; a < F.length; a++) { if (F[a] instanceof Array) { break; } }
      if (a < F.length) {
        var checkme = F[a];
        for (var i = 1; i < checkme.length; i++) {
          var G = new Array(F.length);
          for (var b = 0; b < F.length; b++) {
            G[b] = (F[b] instanceof Array && F[b][0] === checkme[0]) ? F[b][i] : F[b];
          }
          addrule(lineNo, G, k, src, spans);
        }
        return;
      }
      var moves = F.slice(2 + 2 * k);
      for (var m = 0; m < moves.length; m++) {
        if (moves[m] !== '<' && moves[m] !== '>' && moves[m] !== ' ') {
          var ms = spans[2 + 2 * k + m];
          throw new ParseError('WRONG_MOVEMENT', ms.from, ms.to, { found: moves[m] });
        }
      }
      var state = F[0];
      var reads = F.slice(1, 1 + k);
      var key = state + '\u0000' + reads.join('\u0000');
      var idx = rules.length;
      var rule = {
        index: idx,
        line: lineNo,
        source: src,
        state: state,
        read: reads,
        next: F[1 + k],
        write: F.slice(2 + k, 2 + 2 * k),
        move: moves.map(function (mv) { return MOVE_VALUE[mv]; }),
        overriddenBy: -1
      };
      rules.push(rule);
      var prev = keyToRule.get(key);
      if (prev !== undefined) {
        rules[prev].overriddenBy = idx;
        var prevLine = rules[prev].line;
        var tag = src + ':' + rules[prev].source;
        if (rules[prev].source !== src && !overrideSeen[tag]) {
          overrideSeen[tag] = true;
          var sr = sourceRules[src];
          warn('warning', lineNo, sr.from, sr.to, T('Regola ripetuta: vale questa'),
            T('Anche la riga {0} dice cosa fare nello stato «{1}» leggendo «{2}». Il simulatore usa l\'ultima regola scritta e ignora l\'altra.', prevLine + 1, showState(state), reads.map(showSymbol).join(', ')), { code: 'OVERRIDE', other: prevLine });
        }
      }
      keyToRule.set(key, idx);
      sourceRules[src].rules.push(idx);
    }

    function parseRule(ruleStart) {
      var parts = countParts(input);
      var k = 1;
      if (parts >= 8 && (parts - 2) % 3 === 0) { k = (parts - 2) / 3; }
      var types = [0];
      var t;
      for (t = 0; t < k; t++) { types.push(1); }
      types.push(2);
      for (t = 0; t < k; t++) { types.push(3); }
      for (t = 0; t < k; t++) { types.push(4); }
      var grplength = {};
      var fields = [];
      currentSpans = [];
      currentLine = line;
      var src = sourceRules.length;
      var record = { index: src, line: line, from: ruleStart, to: lineEndOf(ruleStart), tapes: k, parts: parts, spans: currentSpans, rules: [], ok: false };
      sourceRules.push(record);
      try {
        for (var i = 0; i < types.length; i++) {
          fields.push(getpart(grplength, types[i], i === types.length - 1));
        }
        record.to = at();
        if (k > MAX_TAPES) { throw new ParseError('TOO_MANY_TAPES', ruleStart, record.to); }
        if (tapes === 0) { tapes = k; }
        else if (k !== tapes) { throw new ParseError('TAPES_MISMATCH', ruleStart, record.to, { found: k, expected: tapes }); }
        addrule(line, fields, k, src, currentSpans);
        record.ok = true;
      } catch (e) {
        if (e instanceof ParseError) { e.parts = parts; }
        throw e;
      }
    }

    function report(e) {
      var msg = MESSAGES[e.code] || [T('Errore nella quintupla'), ''];
      var title = msg[0];
      var hint = msg[1];
      var x = e.extra || {};
      if (e.code === 'WRONG_MOVEMENT') {
        var f = x.found;
        title = T('Movimento non valido: «{0}»', f === ' ' ? '-' : f);
        if (/^[RDLSN]$/.test(f)) {
          hint = T('Qui il movimento si scrive con un simbolo, non con una lettera: < per sinistra, > per destra, - per restare ferma.');
        }
      } else if (e.code === 'CLASS_LENGTH') {
        title = T('Classi di lunghezza diversa ({0} e {1} simboli)', x.expected, x.found);
      } else if (e.code === 'TAPES_MISMATCH') {
        title = T('Questa regola usa {0} nastri, le precedenti {1}', x.found, x.expected);
      } else if (e.code === 'UNEXPECTED') {
        title = T('Testo fuori da una quintupla: «{0}»', x.found);
      }
      if ((/^EMPTY_\d$/.test(e.code) || e.code === 'EXPECTED_COMMA' || e.code === 'EXPECTED_END_OF_RULE') && e.parts > 0 && e.parts !== 5 && !(e.parts >= 8 && (e.parts - 2) % 3 === 0)) {
        title = e.parts === 1 ? T('La quintupla ha 1 parte invece di 5') : T('La quintupla ha {0} parti invece di 5', e.parts);
        hint = T('Servono 5 parti separate da virgole: (stato, simbolo letto, nuovo stato, simbolo scritto, movimento). Per la cella vuota scrivi -');
      }
      var from = Math.max(0, Math.min(e.from, n));
      var to = Math.max(from, Math.min(e.to, n));
      if (to === from && to < n && full.charAt(to) !== '\n') { to = from + 1; }
      errors.push({ severity: 'error', code: e.code, line: lineOf(from), from: from, to: to, title: title, hint: hint });
    }

    function skipLine() {
      var nl = input.indexOf('\n');
      input = nl === -1 ? '' : input.substring(nl);
    }

    while (input.length) {
      var c = input.charAt(0);
      if (c === '#') {
        var cs = at();
        var cnl = input.indexOf('\n');
        comments.push({ line: line, from: cs, to: cnl === -1 ? n : cs + cnl });
        line++;
        input = cnl === -1 ? '' : input.substring(cnl + 1);
      } else if (c === '\n') {
        line++;
        input = input.substring(1);
      } else if (c === ' ') {
        input = input.substring(1);
      } else if (c === '(') {
        var ruleStart = at();
        input = input.substring(1);
        try {
          parseRule(ruleStart);
        } catch (e) {
          if (!(e instanceof ParseError)) { throw e; }
          if (lineOf(e.from) !== line) {
            e.from = ruleStart;
            e.to = lineEndOf(ruleStart);
          }
          report(e);
          skipLine();
        }
      } else {
        var us = at();
        report(new ParseError('UNEXPECTED', us, lineEndOf(us), { found: c }));
        skipLine();
      }
    }

    if (tapes === 0) { tapes = 1; }
    return finish({
      source: text,
      caseSensitive: caseSensitive,
      tapes: tapes,
      rules: rules,
      sourceRules: sourceRules,
      comments: comments,
      errors: errors,
      warnings: warnings,
      lineCount: lineStarts.length
    });
  }

  function showSymbol(s) { return s === ' ' ? '-' : s; }
  function showState(s) { return String(s).replace(/ /g, '-'); }

  /* Derived data shared by the views: active rules, states, symbols,
     reachability, and the tables used to run the machine fast. */
  function finish(p) {
    var active = [];
    var i;
    for (i = 0; i < p.rules.length; i++) { if (p.rules[i].overriddenBy === -1) { active.push(i); } }
    p.active = active;

    var stateIndex = new Map();
    var states = [];
    function addState(s) {
      if (!stateIndex.has(s)) { stateIndex.set(s, states.length); states.push(s); }
      return stateIndex.get(s);
    }
    addState(INITIAL_STATE);
    var symbolSet = new Set();
    var outgoing = new Map();
    for (i = 0; i < active.length; i++) {
      var r = p.rules[active[i]];
      addState(r.state);
      addState(r.next);
      r.read.forEach(function (s) { symbolSet.add(s); });
      r.write.forEach(function (s) { symbolSet.add(s); });
      if (!outgoing.has(r.state)) { outgoing.set(r.state, []); }
      outgoing.get(r.state).push(active[i]);
    }
    p.states = states;
    p.stateIndex = stateIndex;
    p.outgoing = outgoing;
    p.symbols = Array.from(symbolSet).sort(function (a, b) {
      if (a === ' ') { return 1; }
      if (b === ' ') { return -1; }
      return a < b ? -1 : a > b ? 1 : 0;
    });
    p.finalStates = states.filter(function (s) { return !outgoing.has(s); });

    // Reachability from the initial state.
    var reach = new Set([INITIAL_STATE]);
    var queue = [INITIAL_STATE];
    while (queue.length) {
      var s = queue.shift();
      (outgoing.get(s) || []).forEach(function (ri) {
        var nx = p.rules[ri].next;
        if (!reach.has(nx)) { reach.add(nx); queue.push(nx); }
      });
    }
    p.reachable = reach;
    p.ok = p.errors.length === 0;

    if (p.ok && active.length > 0 && !outgoing.has(INITIAL_STATE)) {
      p.warnings.push({ severity: 'warning', code: 'NO_INITIAL', line: -1, from: 0, to: 0, title: T('Nessuna regola parte dallo stato 0'),
        hint: T('La macchina parte sempre dallo stato 0: senza una regola come (0, ..., ..., ..., ...) si ferma subito.') });
    }
    if (p.ok) {
      var seenLines = Object.create(null);
      for (i = 0; i < active.length; i++) {
        var ru = p.rules[active[i]];
        if (!reach.has(ru.state) && !seenLines[ru.line] && outgoing.has(INITIAL_STATE)) {
          seenLines[ru.line] = true;
          var srx = p.sourceRules[ru.source];
          p.warnings.push({ severity: 'info', code: 'UNREACHABLE', line: ru.line, from: srx.from, to: srx.to, title: T('Stato mai raggiunto: «{0}»', showState(ru.state)),
            hint: T('Partendo dallo stato 0 nessuna regola porta in «{0}»: questa regola non verrà mai usata.', showState(ru.state)) });
        }
      }
    }
    if (p.tapes > 1 && p.ok) {
      p.warnings.push({ severity: 'info', code: 'MULTITAPE', line: -1, from: 0, to: 0, title: T('Macchina a {0} nastri', p.tapes),
        hint: T('Le macchine a più nastri sono un\'estensione di TMS2: il simulatore della scuola accetta solo le quintuple a un nastro.') });
    }
    p.warnings.sort(function (a, b) { return a.line - b.line; });

    p.runtime = p.ok ? buildRuntime(p) : null;
    return p;
  }

  function buildRuntime(p) {
    var k = p.tapes;
    var count = p.rules.length;
    var stateIds = p.stateIndex;
    var from = new Int32Array(count);
    var to = new Int32Array(count);
    var read = new Int32Array(count * k);
    var write = new Int32Array(count * k);
    var move = new Int8Array(count * k);
    var map = new Map();
    for (var i = 0; i < count; i++) {
      var r = p.rules[i];
      // Overridden rules never fire, but their states must have an id.
      if (!stateIds.has(r.state)) { stateIds.set(r.state, p.states.length); p.states.push(r.state); }
      if (!stateIds.has(r.next)) { stateIds.set(r.next, p.states.length); p.states.push(r.next); }
      from[i] = stateIds.get(r.state);
      to[i] = stateIds.get(r.next);
      for (var t = 0; t < k; t++) {
        read[i * k + t] = r.read[t].length === 1 ? r.read[t].charCodeAt(0) : -1;
        write[i * k + t] = r.write[t].length === 1 ? r.write[t].charCodeAt(0) : BLANK_CODE;
        move[i * k + t] = r.move[t];
      }
    }
    for (var a = 0; a < p.active.length; a++) {
      var ri = p.active[a];
      var key = ruleKey(from[ri], read, ri * k, k);
      if (key !== null) { map.set(key, ri); }
    }
    return { k: k, from: from, to: to, read: read, write: write, move: move, map: map, initial: stateIds.get(INITIAL_STATE), stateNames: p.states };
  }

  function ruleKey(state, codes, offset, k) {
    if (k === 1) {
      return codes[offset] < 0 ? null : state * 65536 + codes[offset];
    }
    var s = state + ':';
    for (var t = 0; t < k; t++) {
      if (codes[offset + t] < 0) { return null; }
      s += String.fromCharCode(codes[offset + t]);
    }
    return s;
  }

  /* A tape that grows in both directions. Position 0 is the first input cell. */
  function Tape(text) {
    var len = text.length;
    var cap = 64;
    while (cap < len * 2 + 64) { cap *= 2; }
    this.data = new Uint16Array(cap).fill(BLANK_CODE);
    this.origin = (cap - len) >> 1;
    for (var i = 0; i < len; i++) { this.data[this.origin + i] = text.charCodeAt(i); }
    this.lo = 0;
    this.hi = Math.max(0, len - 1);
  }
  Tape.prototype.get = function (p) {
    var i = p + this.origin;
    return (i >= 0 && i < this.data.length) ? this.data[i] : BLANK_CODE;
  };
  Tape.prototype.set = function (p, v) {
    var i = p + this.origin;
    if (i < 0 || i >= this.data.length) {
      this.grow(p);
      i = p + this.origin;
    }
    this.data[i] = v;
  };
  Tape.prototype.grow = function (p) {
    var old = this.data;
    var cap = old.length;
    var shift = 0;
    do {
      cap *= 2;
      shift = (cap - old.length) >> 1;
    } while (p + this.origin + shift < 0 || p + this.origin + shift >= cap);
    var data = new Uint16Array(cap).fill(BLANK_CODE);
    data.set(old, shift);
    this.data = data;
    this.origin += shift;
  };
  Tape.prototype.text = function (from, to) {
    var s = '';
    for (var p = from; p <= to; p++) { s += String.fromCharCode(this.get(p)); }
    return s;
  };
  /* Content without the empty cells at both ends, like the contest grader. */
  Tape.prototype.output = function () {
    var a = this.lo;
    var b = this.hi;
    while (a <= b && this.get(a) === BLANK_CODE) { a++; }
    while (b >= a && this.get(b) === BLANK_CODE) { b--; }
    return a > b ? { text: '', from: 0, to: -1 } : { text: this.text(a, b), from: a, to: b };
  };
  Tape.prototype.clone = function () {
    var t = Object.create(Tape.prototype);
    t.data = this.data.slice();
    t.origin = this.origin;
    t.lo = this.lo;
    t.hi = this.hi;
    return t;
  };

  function Machine(runtime, inputs) {
    this.rt = runtime;
    this.k = runtime.k;
    this.tapes = [];
    this.heads = new Int32Array(this.k);
    for (var t = 0; t < this.k; t++) { this.tapes.push(new Tape(inputs[t] || '')); }
    this.state = runtime.initial;
    this.steps = 0;
  }
  /* Index of the rule that applies now, or -1 if the machine stops. */
  Machine.prototype.next = function () {
    var rt = this.rt;
    var r;
    if (this.k === 1) {
      r = rt.map.get(this.state * 65536 + this.tapes[0].get(this.heads[0]));
    } else {
      var s = this.state + ':';
      for (var t = 0; t < this.k; t++) { s += String.fromCharCode(this.tapes[t].get(this.heads[t])); }
      r = rt.map.get(s);
    }
    return r === undefined ? -1 : r;
  };
  Machine.prototype.apply = function (r) {
    var rt = this.rt;
    var k = this.k;
    for (var t = 0; t < k; t++) {
      var tape = this.tapes[t];
      tape.set(this.heads[t], rt.write[r * k + t]);
      var h = this.heads[t] + rt.move[r * k + t];
      this.heads[t] = h;
      if (h < tape.lo) { tape.lo = h; }
      if (h > tape.hi) { tape.hi = h; }
    }
    this.state = rt.to[r];
    this.steps++;
  };
  Machine.prototype.revert = function (r) {
    var rt = this.rt;
    var k = this.k;
    for (var t = 0; t < k; t++) {
      var h = this.heads[t] - rt.move[r * k + t];
      this.heads[t] = h;
      this.tapes[t].set(h, rt.read[r * k + t]);
    }
    this.state = rt.from[r];
    this.steps--;
  };
  Machine.prototype.symbolAt = function (t, p) {
    return String.fromCharCode(this.tapes[t].get(p));
  };
  Machine.prototype.stateName = function () {
    return this.rt.stateNames[this.state];
  };

  /* A recorded computation: the trace keeps the index of the rule used at
     every step, enough to move forwards and backwards. "front" computes,
     "view" follows the step shown on screen. */
  function Run(program, inputs, options) {
    options = options || {};
    if (!program.runtime) { throw new Error(T('Il programma contiene errori')); }
    this.program = program;
    this.rt = program.runtime;
    var cs = program.caseSensitive;
    this.inputs = [];
    for (var t = 0; t < this.rt.k; t++) { this.inputs.push(normalizeTapeText((inputs || [])[t], cs)); }
    this.limit = options.limit || 1000000;
    this.trace = new Int32Array(1024);
    this.length = 0;
    this.halted = false;
    this.front = new Machine(this.rt, this.inputs);
    this.view = new Machine(this.rt, this.inputs);
    this.compute(this.limit);
  }
  Run.prototype.compute = function (maxSteps) {
    var m = this.front;
    var trace = this.trace;
    var len = this.length;
    while (len < maxSteps) {
      var r = m.next();
      if (r < 0) { this.halted = true; break; }
      m.apply(r);
      if (len === trace.length) {
        var bigger = new Int32Array(trace.length * 2);
        bigger.set(trace);
        trace = bigger;
      }
      trace[len++] = r;
    }
    if (!this.halted && m.next() < 0) { this.halted = true; }
    this.trace = trace;
    this.length = len;
  };
  Run.prototype.extend = function (more) {
    if (this.halted) { return; }
    this.limit += more;
    this.compute(this.limit);
  };
  Run.prototype.seek = function (step) {
    step = Math.max(0, Math.min(this.length, step | 0));
    var v = this.view;
    while (v.steps < step) { v.apply(this.trace[v.steps]); }
    while (v.steps > step) { v.revert(this.trace[v.steps - 1]); }
    return step;
  };
  Run.prototype.ruleAt = function (step) {
    return step >= 0 && step < this.length ? this.trace[step] : -1;
  };
  Run.prototype.isEnd = function (step) {
    return this.halted && step >= this.length;
  };
  /* Final result (only meaningful when the machine has stopped). */
  Run.prototype.result = function () {
    var f = this.front;
    return {
      halted: this.halted,
      steps: this.length,
      state: f.stateName(),
      outputs: f.tapes.map(function (tape) { return tape.output().text; })
    };
  };

  /* Runs the machine without recording, like the contest grader: it must
     stop within maxSteps steps. */
  function evaluate(program, inputs, maxSteps) {
    maxSteps = maxSteps || 100000;
    if (!program.runtime) { return { status: 'error', steps: 0, output: '', outputs: [], state: '' }; }
    var rt = program.runtime;
    var ins = [];
    for (var t = 0; t < rt.k; t++) { ins.push(normalizeTapeText((inputs || [])[t], program.caseSensitive)); }
    var m = new Machine(rt, ins);
    var halted = false;
    for (;;) {
      var r = m.next();
      if (r < 0) { halted = true; break; }
      if (m.steps >= maxSteps) { break; }
      m.apply(r);
    }
    var outputs = m.tapes.map(function (tape) { return tape.output().text; });
    return { status: halted ? 'halted' : 'timeout', steps: m.steps, state: m.stateName(), output: outputs[0], outputs: outputs, machine: m };
  }

  /* Expected values are compared like the contest grader: upper case,
     without the spaces at both ends. */
  function normalizeExpected(text, caseSensitive) {
    var s = normalizeTapeText(text, caseSensitive);
    return s.replace(/^ +/, '').replace(/ +$/, '');
  }

  function check(program, test, maxSteps) {
    var res = evaluate(program, test.inputs || [test.input], maxSteps);
    var out = {
      input: test.input,
      inputs: test.inputs || [test.input],
      expected: test.expected,
      expectedState: test.expectedState,
      status: res.status,
      steps: res.steps,
      state: res.state,
      output: res.output,
      pass: false
    };
    if (res.status === 'halted') {
      var okTape = test.expected == null || normalizeExpected(test.expected, program.caseSensitive) === res.output;
      var okState = test.expectedState == null || normalizeExpected(test.expectedState, program.caseSensitive) === res.state;
      out.pass = okTape && okState;
    }
    return out;
  }

  return {
    compile: compile,
    Run: Run,
    Machine: Machine,
    Tape: Tape,
    evaluate: evaluate,
    check: check,
    normalizeTapeText: normalizeTapeText,
    normalizeExpected: normalizeExpected,
    showSymbol: showSymbol,
    showState: showState,
    unescapedIndexOf: unescapedIndexOf,
    ALPHABET: ALPHABET,
    BLANK: BLANK,
    BLANK_CODE: BLANK_CODE,
    INITIAL_STATE: INITIAL_STATE,
    MAX_TAPES: MAX_TAPES,
    PART_NAMES: PART_NAMES
  };
}));
