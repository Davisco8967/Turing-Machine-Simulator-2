/* Automatic layout of the state diagram: states in columns by distance from
   the initial state (left to right), ordered inside each column to reduce
   crossings. Saved positions win; new states are placed next to a
   neighbour. */
(function () {
  'use strict';
  var TMS = window.TMS = window.TMS || {};

  function layered(states, pairs, initial, opts) {
    opts = opts || {};
    var dx = opts.dx || 190;
    var dy = opts.dy || 128;
    var out = new Map();
    var adj = new Map();
    var radj = new Map();
    states.forEach(function (s) { adj.set(s, []); radj.set(s, []); });
    pairs.forEach(function (p) {
      if (p[0] === p[1] || !adj.has(p[0]) || !adj.has(p[1])) { return; }
      adj.get(p[0]).push(p[1]);
      radj.get(p[1]).push(p[0]);
    });
    var layer = new Map();
    function bfs(start, base) {
      var q = [start];
      layer.set(start, base);
      while (q.length) {
        var s = q.shift();
        adj.get(s).forEach(function (n) {
          if (!layer.has(n)) { layer.set(n, layer.get(s) + 1); q.push(n); }
        });
      }
    }
    if (adj.has(initial)) { bfs(initial, 0); }
    var maxLayer = 0;
    layer.forEach(function (l) { maxLayer = Math.max(maxLayer, l); });
    states.forEach(function (s) {
      if (!layer.has(s)) {
        // Unreachable: place after a predecessor if it has one, else in a new column.
        var pred = radj.get(s).find(function (p) { return layer.has(p); });
        bfs(s, pred ? layer.get(pred) + 1 : maxLayer + 1);
        layer.forEach(function (l) { maxLayer = Math.max(maxLayer, l); });
      }
    });
    var columns = [];
    states.forEach(function (s) {
      var l = layer.get(s);
      (columns[l] = columns[l] || []).push(s);
    });
    for (var c = 0; c < columns.length; c++) { columns[c] = columns[c] || []; }
    var pos = new Map();
    function index() {
      columns.forEach(function (col) { col.forEach(function (s, i) { pos.set(s, i - (col.length - 1) / 2); }); });
    }
    index();
    function bary(s, useIn, useOut) {
      var sum = 0;
      var n = 0;
      if (useIn) { radj.get(s).forEach(function (p) { if (p !== s) { sum += pos.get(p); n++; } }); }
      if (useOut) { adj.get(s).forEach(function (p) { if (p !== s) { sum += pos.get(p); n++; } }); }
      return n ? sum / n : pos.get(s);
    }
    for (var it = 0; it < 6; it++) {
      var forward = it % 2 === 0;
      for (var ci = forward ? 1 : columns.length - 2; forward ? ci < columns.length : ci >= 0; ci += forward ? 1 : -1) {
        var col = columns[ci];
        var keys = new Map();
        col.forEach(function (s) { keys.set(s, bary(s, forward, !forward)); });
        col.sort(function (a, b) { return keys.get(a) - keys.get(b); });
        index();
      }
    }
    columns.forEach(function (col, ci) {
      col.forEach(function (s, i) {
        var off = col.length % 2 === 0 ? 0 : 0;
        out.set(s, { x: ci * dx, y: (i - (col.length - 1) / 2) * dy + off });
      });
    });
    return out;
  }

  /* saved: { name: [x, y] } */
  function place(states, pairs, initial, saved, opts) {
    saved = saved || {};
    var auto = layered(states, pairs, initial, opts);
    var hasSaved = states.some(function (s) { return saved[s]; });
    if (!hasSaved) { return { positions: auto, changed: true }; }
    var out = new Map();
    var missing = [];
    states.forEach(function (s) {
      if (saved[s]) { out.set(s, { x: saved[s][0], y: saved[s][1] }); } else { missing.push(s); }
    });
    var dx = (opts && opts.dx) || 190;
    var dy = (opts && opts.dy) || 128;
    function free(x, y) {
      var ok = true;
      out.forEach(function (p) { if (Math.abs(p.x - x) < 120 && Math.abs(p.y - y) < 90) { ok = false; } });
      return ok;
    }
    missing.forEach(function (s) {
      var anchor = null;
      pairs.some(function (p) {
        if (p[1] === s && p[0] !== s && out.has(p[0])) { anchor = out.get(p[0]); return true; }
        return false;
      });
      if (!anchor) {
        pairs.some(function (p) {
          if (p[0] === s && p[1] !== s && out.has(p[1])) { anchor = { x: out.get(p[1]).x - 2 * dx, y: out.get(p[1]).y }; return true; }
          return false;
        });
      }
      var x;
      var y;
      if (anchor) {
        x = anchor.x + dx;
        y = anchor.y;
      } else {
        var maxX = -Infinity;
        var minY = Infinity;
        out.forEach(function (p) { maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); });
        x = out.size ? maxX + dx : 0;
        y = out.size ? minY : 0;
      }
      var tries = 0;
      while (!free(x, y) && tries < 40) {
        tries++;
        y += (tries % 2 ? 1 : -1) * dy * Math.ceil(tries / 2) * 0.75;
        if (tries % 8 === 0) { x += dx * 0.6; }
      }
      out.set(s, { x: x, y: y });
    });
    return { positions: out, changed: missing.length > 0 };
  }

  TMS.layout = { layered: layered, place: place };
})();
