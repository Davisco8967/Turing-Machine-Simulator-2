#!/usr/bin/env node
/* The English texts of the app (app/js/lang-en.js), keyed by the Italian ones.

     node tools/i18n-app.js missing        numbered list of the Italian texts without English
     node tools/i18n-app.js merge FILE     add the translations of FILE (same numbers, "### n" + text)

   The texts are: the first argument of every T('...') in app/js and in the
   landing script, and the data of examples, exercises and guide (titles,
   descriptions, HTML, comments of the machines). */
'use strict';
var fs = require('fs');
var path = require('path');
var vm = require('vm');

var root = path.join(__dirname, '..');
var DICT = path.join(root, 'app/js/lang-en.js');
var SOURCES = fs.readdirSync(path.join(root, 'app/js')).filter(function (f) { return /\.js$/.test(f) && f !== 'lang-en.js'; })
  .map(function (f) { return 'app/js/' + f; }).concat(['assets/js/landing.js']);

function load(files, lang) {
  var sb = { console: console };
  sb.self = sb; sb.window = sb;
  sb.document = { documentElement: { getAttribute: function () { return lang; } } };
  vm.createContext(sb);
  files.forEach(function (f) { vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), sb, { filename: f }); });
  return sb.TMS;
}

function dict() { return load(['app/js/lang-en.js'], 'it').EN || {}; }

function keys() {
  var out = [];
  var add = function (s) { if (s && /[A-Za-zÀ-ÿ]{2,}/.test(s) && out.indexOf(s) < 0) { out.push(s); } };
  SOURCES.forEach(function (f) {
    var src = fs.readFileSync(path.join(root, f), 'utf8');
    var re = /\bT\(\s*('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*")/g, m;
    while ((m = re.exec(src))) { add(Function('return ' + m[1])()); }
  });
  // fixed texts of the app page (translated at start by TMS.translatePage)
  var page = fs.readFileSync(path.join(root, 'app/index.html'), 'utf8').replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '');
  var dec = function (s) { return s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'"); };
  var m;
  var reText = />([^<>]+)</g;
  while ((m = reText.exec(page))) { add(dec(m[1]).trim()); }
  var reAttr = /\s(?:title|aria-label|placeholder|alt|data-tip)="([^"]+)"/g;
  while ((m = reAttr.exec(page))) { add(dec(m[1]).trim()); }
  var TMS = load(['app/js/i18n.js', 'app/js/examples.js', 'app/js/exercises.js', 'app/js/guide.js'], 'it');
  var comments = function (code) {
    (code || '').split('\n').forEach(function (line) {
      var k = TMS.commentAt(line);
      if (k >= 0) { add(line.slice(k + 1).trim()); }
    });
  };
  TMS.examples.forEach(function (ex) { add(ex.title); add(ex.description); add(ex.tag); comments(ex.code); });
  add(TMS.welcome.name); comments(TMS.welcome.code);
  TMS.exercises.list.forEach(function (ex) { add(ex.title); add(ex.summary); add(ex.text); add(ex.hint); });
  TMS.guide.sections.forEach(function (sec) {
    add(sec.title); add(sec.html);
    (sec.tries || []).forEach(function (t) { add(t.label); comments(t.code); });
  });
  return out;
}

function missing() { var d = dict(); return keys().filter(function (k) { return !Object.prototype.hasOwnProperty.call(d, k); }); }

function write(d) {
  var body = Object.keys(d).map(function (k) { return '    ' + JSON.stringify(k) + ': ' + JSON.stringify(d[k]); }).join(',\n');
  fs.writeFileSync(DICT, '/* English texts of TMS2, keyed by the Italian ones (see i18n.js).\n' +
    '   Written by tools/i18n-app.js: run "node tools/i18n-app.js missing" to see what is left. */\n' +
    '(function (root) {\n  \'use strict\';\n  var TMS = root.TMS = root.TMS || {};\n  TMS.EN = {\n' + body + '\n  };\n' +
    '}(typeof self !== \'undefined\' ? self : this));\n');
}

var cmd = process.argv[2];
if (!fs.existsSync(DICT)) { write({}); }
if (cmd === 'missing') {
  missing().forEach(function (k, i) { console.log('### ' + (i + 1) + '\n' + k); });
} else if (cmd === 'merge') {
  // the numbers refer to the list printed by "missing", or to the list in a 4th argument
  var numbered = function (file) {
    var p = fs.readFileSync(file, 'utf8').split(/^### (\d+)\n/m), out = [];
    for (var j = 1; j < p.length; j += 2) { out[+p[j] - 1] = p[j + 1].replace(/\n$/, ''); }
    return out;
  };
  var list = process.argv[4] ? numbered(process.argv[4]) : missing();
  var parts = fs.readFileSync(process.argv[3], 'utf8').split(/^### (\d+)\n/m);
  var d = dict();
  var n = 0;
  for (var i = 1; i < parts.length; i += 2) {
    var k = list[+parts[i] - 1];
    var v = parts[i + 1].replace(/\s+$/, '');
    if (k === undefined) { console.error('no text number ' + parts[i]); continue; }
    // spaces at the ends of the Italian text stay where they are
    d[k] = v === '=' ? k : k.match(/^\s*/)[0] + v.trim() + k.match(/\s*$/)[0];
    n++;
  }
  write(d);
  console.log('merged ' + n + ' of ' + list.length + '; still missing ' + missing().length);
} else {
  var left = missing();
  console.log(keys().length + ' texts, ' + left.length + ' without English');
  process.exit(left.length ? 1 : 0);
}
