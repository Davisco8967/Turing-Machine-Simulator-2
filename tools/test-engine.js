#!/usr/bin/env node
/* Tests for the TMS2 engine.

   1. Differential test: thousands of random programs (valid and broken) run
      both on TMS2 and on the original JSTMSimulator engine
      (tools/reference/TuringMachine.js, MIT). They must agree on errors
      (and their line), steps, final state and final tape.
   2. Unit tests for the extensions: going backwards, multiple tapes.
   3. Every exercise has its reference solution (tools/solutions.js): it
      must pass all the tests of the exercise.
   4. Every example must compile and stop.

   Run with: node tools/test-engine.js */
'use strict';

var fs = require('fs');
var path = require('path');
var vm = require('vm');
var assert = require('assert');

var root = path.join(__dirname, '..');
var E = require(path.join(root, 'app/js/engine.js'));

var sandbox = {};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, 'reference/TuringMachine.js'), 'utf8') + '\nthis.TuringMachine = TuringMachine;', sandbox);
var RefTM = sandbox.TuringMachine;

var failures = 0;
var checks = 0;
function ok(cond, message) {
  checks++;
  if (!cond) {
    failures++;
    console.error('FAIL: ' + message);
  }
}

function refRun(code, tape, maxSteps) {
  var out = { error: null, stopped: false };
  var tm = new RefTM({
    code: code,
    tapetext: tape,
    onstop: function () { out.stopped = true; },
    onerror: function (e) { out.error = e; },
    onwarning: function () {}
  });
  tm.start();
  while (!out.error && tm.stepcount <= maxSteps && tm.tick()) { /* run */ }
  out.steps = tm.stepcount;
  out.state = tm.currstate;
  out.tape = String(tm.tapetext).replace(new RegExp('^ *(.*?) *$'), '$1');
  out.line = tm.currtickline;
  return out;
}

function mineRun(code, tape, maxSteps) {
  var p = E.compile(code);
  if (!p.ok) { return { error: p.errors[0], program: p }; }
  var res = E.evaluate(p, [tape], maxSteps);
  return { error: null, program: p, stopped: res.status === 'halted', steps: res.steps, state: res.state, tape: res.output };
}

/* ---------- random programs ---------- */

var seed = 12345;
function rnd() {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
}
function pick(list) { return list[Math.floor(rnd() * list.length)]; }
function chance(p) { return rnd() < p; }

var STATES = ['0', '1', '2', '3', 'q1', 'Q2', 'fine', 'a-b', 'x\\,y'];
var SYMBOLS = ['0', '1', 'a', 'B', '-', '-', '#', '+', '\\-', '\\,', 'x', '*', '^'];
var CLASSES = ['[01]', '[10]', '{ab}', '[0..2]', '[^0]', '[a-]', '{01}', '[A..C]', '01', '[\\,1]', '[9..7]'];
var MOVES = ['<', '>', '-', '<', '>', '-', '[<>]', '{-<}', 'R'];
var classRate = 0.18;

function randField(kind) {
  if (kind === 'state') {
    if (chance(0.08)) { return 'q[12]'; }
    return pick(STATES);
  }
  if (kind === 'sym') {
    if (chance(classRate)) { return pick(CLASSES); }
    return pick(SYMBOLS);
  }
  return chance(0.95) ? pick(MOVES.slice(0, 6)) : pick(MOVES);
}

function sp() { return chance(0.7) ? (chance(0.5) ? ' ' : '') : (chance(0.5) ? '  ' : '\t'); }

function randRule() {
  var parts = [randField('state'), randField('sym'), randField('state'), randField('sym'), randField('move')];
  if (chance(0.03)) { parts.splice(Math.floor(rnd() * 5), 1); }
  if (chance(0.02)) { parts.push(randField('sym')); }
  var s = '(' + sp() + parts.join(sp() + ',' + sp()) + sp() + ')';
  if (chance(0.02)) { s = s.substring(0, s.length - 1); }
  if (chance(0.015)) { s = s.replace(',', ''); }
  return s;
}

function randProgram() {
  classRate = chance(0.5) ? 0.18 : 0.02;
  var lines = [];
  var count = 1 + Math.floor(rnd() * 12);
  for (var i = 0; i < count; i++) {
    var r = rnd();
    if (r < 0.1) { lines.push('# commento ' + i); }
    else if (r < 0.14) { lines.push(''); }
    else if (r < 0.16) { lines.push('ciao'); }
    else if (r < 0.25) { lines.push(randRule() + ' ' + randRule()); }
    else if (r < 0.3) { lines.push(randRule() + ' # fine riga'); }
    else { lines.push(sp() + randRule()); }
  }
  var code = lines.join(chance(0.1) ? '\r\n' : '\n');
  if (chance(0.3)) { code = code.toLowerCase(); }
  return code;
}

function randTape() {
  var len = Math.floor(rnd() * 9);
  var s = '';
  for (var i = 0; i < len; i++) { s += pick(['0', '1', 'a', 'b', ' ', '#', '+', 'x', '-', ',']); }
  return s;
}

function differential(iterations) {
  var agree = { errors: 0, runs: 0, timeouts: 0 };
  for (var i = 0; i < iterations; i++) {
    var code = randProgram();
    var tape = randTape();
    var ref = refRun(code, tape, 3000);
    var mine = mineRun(code, tape, 3000);
    var label = '\n--- program ---\n' + code + '\n--- tape: ' + JSON.stringify(tape);
    if (ref.error) {
      if (!mine.error && mine.program.tapes > 1) { continue; }
      ok(!!mine.error, 'the original reports an error, TMS2 does not: ' + JSON.stringify(ref.error) + label);
      if (mine.error) {
        ok(mine.error.line === ref.error.errorLine, 'error on a different line: original ' + ref.error.errorLine + ', TMS2 ' + mine.error.line + ' (' + mine.error.title + ')' + label);
        agree.errors++;
      }
      continue;
    }
    ok(!mine.error, 'TMS2 reports an error, the original does not: ' + (mine.error && mine.error.title + ' line ' + mine.error.line) + label);
    if (mine.error) { continue; }
    ok(mine.stopped === ref.stopped, 'stop differs: original ' + ref.stopped + ', TMS2 ' + mine.stopped + label);
    if (ref.stopped) {
      ok(mine.steps === ref.steps, 'steps differ: original ' + ref.steps + ', TMS2 ' + mine.steps + label);
      ok(mine.state === ref.state, 'final state differs: original ' + JSON.stringify(ref.state) + ', TMS2 ' + JSON.stringify(mine.state) + label);
      ok(mine.tape === ref.tape, 'final tape differs: original ' + JSON.stringify(ref.tape) + ', TMS2 ' + JSON.stringify(mine.tape) + label);
      agree.runs++;
    } else {
      agree.timeouts++;
    }
  }
  return agree;
}

/* ---------- unit tests ---------- */

function unitTests() {
  // Hello world from the contest server.
  var p = E.compile('# Programma di esempio\n(0, -, 1, C, >)\n(1, -, 2, I, >)\n(2, -, 3, A, >)\n(3, -, 4, O, >)\n');
  ok(p.ok, 'hello compiles');
  var run = new E.Run(p, ['']);
  ok(run.halted && run.length === 4, 'hello stops after 4 steps');
  ok(run.result().outputs[0] === 'CIAO', 'hello writes CIAO');

  // Backwards and forwards give the same tape.
  var inc = E.compile([
    '# incremento binario',
    '(0, 0, 0, 0, >) (0, 1, 0, 1, >) (0, -, 1, -, <)',
    '(1, 1, 1, 0, <) (1, 0, 2, 1, -) (1, -, 2, 1, -)'
  ].join('\n'));
  ok(inc.ok, 'increment compiles');
  var r2 = new E.Run(inc, ['1011']);
  ok(r2.result().outputs[0] === '1100', 'increment of 1011 is 1100, got ' + r2.result().outputs[0]);
  var total = r2.length;
  r2.seek(total);
  var endTape = r2.view.tapes[0].output().text;
  r2.seek(0);
  ok(r2.view.tapes[0].output().text === '1011' && r2.view.heads[0] === 0 && r2.view.stateName() === '0', 'seek(0) restores the input');
  r2.seek(3);
  r2.seek(total);
  ok(r2.view.tapes[0].output().text === endTape, 'seek back to the end gives the same tape');

  // Errors are explained and located.
  var bad = E.compile('(0, 1, 1, 0)\n(0, 1, 0, 1, R)\nciao\n');
  ok(bad.errors.length === 3, 'three errors reported, got ' + bad.errors.length);
  ok(bad.errors[0].line === 0 && /4 parti/.test(bad.errors[0].title), 'missing part explained');
  ok(bad.errors[1].line === 1 && /Movimento/.test(bad.errors[1].title), 'wrong movement explained');
  ok(bad.errors[2].line === 2, 'stray text located');

  // Last rule wins, with a warning.
  var dup = E.compile('(0, 1, 0, X, >)\n(0, 1, 0, Y, >)');
  ok(dup.ok && dup.warnings.some(function (w) { return w.code === 'OVERRIDE' && w.line === 1; }), 'repeated rule warning');
  ok(E.evaluate(dup, ['11']).output === 'YY', 'last rule wins');

  // Character classes and the ^ wildcard.
  var shift = E.compile('(0, [A..Y], 0, [B..Z], >)');
  ok(E.evaluate(shift, ['CIAO']).output === 'DJBP', 'zipped classes');
  var any = E.compile('(0, ^, 0, ^, >)\n(0, -, 1, !, -)');
  ok(E.evaluate(any, ['AB1']).output === 'AB1!', 'negated empty class matches any symbol');

  // Two tapes: copy the input on the second tape.
  var copy = E.compile([
    '(0, [01], -, 0, [01], [01], >, >)',
    '(0, -, -, 1, -, -, -, -)'
  ].join('\n'));
  ok(copy.ok && copy.tapes === 2, 'two-tape machine compiles');
  var res = E.evaluate(copy, ['1101', '']);
  ok(res.outputs[1] === '1101' && res.status === 'halted', 'two-tape copy, got ' + JSON.stringify(res.outputs));
  var mixed = E.compile('(0, 1, 0, 1, >)\n(0, 1, -, 1, 1, -, >, >)');
  ok(!mixed.ok && mixed.errors[0].code === 'TAPES_MISMATCH', 'mixing tape counts is an error');

  // Timeouts.
  var loop = E.compile('(0, -, 0, -, >)');
  var t = E.check(loop, { input: '', expected: '' }, 500);
  ok(t.status === 'timeout' && !t.pass, 'infinite loop times out');
  var runLoop = new E.Run(loop, [''], { limit: 1000 });
  ok(!runLoop.halted && runLoop.length === 1000, 'run stops at the limit');
  runLoop.extend(500);
  ok(runLoop.length === 1500, 'run can be extended');

  // Case sensitivity option.
  var cs = E.compile('(0, a, 0, b, >)', { caseSensitive: true });
  ok(E.evaluate(cs, ['aA']).output === 'bA', 'case-sensitive mode');
}

/* ---------- exercises and examples ---------- */

function loadBrowserScript(file) {
  var ctx = { TMS: {}, self: {} };
  ctx.self = ctx;
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), ctx, { filename: file });
  return ctx.TMS;
}

function exerciseTests() {
  var exFile = path.join(root, 'app/js/exercises.js');
  var solFile = path.join(__dirname, 'solutions.js');
  if (!fs.existsSync(exFile) || !fs.existsSync(solFile)) { return 0; }
  var exercises = loadBrowserScript('app/js/exercises.js').exercises;
  var solutions = require(solFile);
  var count = 0;
  exercises.list.forEach(function (ex) {
    var sol = solutions[ex.id];
    ok(!!sol, 'exercise ' + ex.id + ' has a reference solution');
    if (!sol) { return; }
    var p = E.compile(sol, { caseSensitive: !!ex.caseSensitive });
    ok(p.ok, 'solution of ' + ex.id + ' compiles: ' + (p.errors[0] && p.errors[0].title + ' line ' + (p.errors[0].line + 1)));
    if (!p.ok) { return; }
    ok(ex.tests.length >= 3, 'exercise ' + ex.id + ' has at least 3 tests');
    ex.tests.forEach(function (test) {
      var r = E.check(p, test, ex.maxSteps || 100000);
      ok(r.pass, 'exercise ' + ex.id + ': input ' + JSON.stringify(test.input) + ' expected ' + JSON.stringify(test.expected) + ' got ' + JSON.stringify(r.output) + ' (' + r.status + ', ' + r.steps + ' steps)');
    });
    (ex.examples || []).forEach(function (test) {
      var r = E.check(p, test, ex.maxSteps || 100000);
      ok(r.pass, 'exercise ' + ex.id + ' example ' + JSON.stringify(test.input) + ' got ' + JSON.stringify(r.output));
    });
    count++;
  });
  return count;
}

function exampleTests() {
  var file = path.join(root, 'app/js/examples.js');
  if (!fs.existsSync(file)) { return 0; }
  var examples = loadBrowserScript('app/js/examples.js').examples;
  examples.forEach(function (ex) {
    var p = E.compile(ex.code, { caseSensitive: !!ex.caseSensitive });
    ok(p.ok, 'example ' + ex.id + ' compiles: ' + (p.errors[0] && p.errors[0].title + ' line ' + (p.errors[0].line + 1)));
    if (!p.ok) { return; }
    var warnings = p.warnings.filter(function (w) { return w.severity === 'warning'; });
    ok(warnings.length === 0, 'example ' + ex.id + ' has no warnings: ' + warnings.map(function (w) { return w.title; }).join('; '));
    var res = E.evaluate(p, ex.tapes || [ex.tape || ''], 200000);
    ok(res.status === 'halted' || ex.endless, 'example ' + ex.id + ' stops');
    if (ex.expected != null) {
      ok(res.output === E.normalizeExpected(ex.expected), 'example ' + ex.id + ' gives ' + JSON.stringify(ex.expected) + ', got ' + JSON.stringify(res.output));
    }
  });
  return examples.length;
}

var started = Date.now();
var agreement = differential(Number(process.env.ITER || 6000));
unitTests();
var exCount = exerciseTests();
var exampleCount = exampleTests();
console.log('Differential test: ' + agreement.runs + ' runs, ' + agreement.errors + ' errors and ' + agreement.timeouts + ' timeouts match the original simulator.');
console.log('Exercises checked: ' + exCount + ', examples checked: ' + exampleCount + '.');
console.log(checks + ' checks, ' + failures + ' failures (' + (Date.now() - started) + ' ms).');
process.exit(failures ? 1 : 0);
