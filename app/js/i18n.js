/* Languages. The program is written in Italian; the English texts are in
   lang-en.js (TMS.EN), keyed by the Italian text. The language is the one of
   the page: <html lang="en"> gives English (the app sets it before loading,
   from ?lang=, the saved choice or the browser).

   T('Passo {0} di {1}', a, b)   the text in the page language, with {0}, {1}... filled in
   TMS.code(src)                 the comments (# ...) of a machine, translated
   Texts missing from TMS.EN stay in Italian: tools/i18n-app.js lists them. */
(function (root) {
  'use strict';
  var TMS = root.TMS = root.TMS || {};
  var doc = root.document;
  var lang = doc && /^en/i.test(doc.documentElement.getAttribute('lang') || '') ? 'en' : 'it';
  var has = Object.prototype.hasOwnProperty;

  TMS.lang = lang;

  function fill(s, args) {
    for (var i = 1; i < args.length; i++) { s = s.split('{' + (i - 1) + '}').join(String(args[i])); }
    return s;
  }

  TMS.T = function (s) {
    var d = TMS.EN;
    var out = lang === 'en' && d && has.call(d, s) ? d[s] : s;
    return arguments.length > 1 ? fill(out, arguments) : out;
  };

  // Where the comment of a line starts: a # outside the parentheses of a rule
  // (inside a rule # is a symbol), or -1.
  TMS.commentAt = function (line) {
    var depth = 0;
    for (var i = 0; i < line.length; i++) {
      var c = line.charAt(i);
      if (c === '\\') { i++; continue; }
      if (c === '(') { depth++; } else if (c === ')') { depth = Math.max(0, depth - 1); } else if (c === '#' && depth === 0) { return i; }
    }
    return -1;
  };

  // Comments of a machine: the text after # on each line, when it is known.
  TMS.code = function (src) {
    if (lang !== 'en' || !TMS.EN || !src) { return src; }
    return src.split('\n').map(function (line) {
      var k = TMS.commentAt(line);
      if (k < 0) { return line; }
      var text = line.slice(k + 1).trim();
      if (!text || !has.call(TMS.EN, text)) { return line; }
      return line.slice(0, k + 1) + ' ' + TMS.EN[text];
    }).join('\n');
  };

  // The fixed texts of a page (text between tags, title, aria-label,
  // placeholder, alt): the app page is written in Italian like the code.
  var ATTRS = ['title', 'aria-label', 'placeholder', 'alt', 'data-tip'];
  TMS.translatePage = function (node) {
    if (lang !== 'en' || !TMS.EN || !doc) { return; }
    var d = TMS.EN;
    var tr = function (s) {
      var t = s.trim();
      return t && has.call(d, t) ? s.replace(t, d[t]) : s;
    };
    var walk = doc.createTreeWalker(node || doc.body, 4, null);
    var n;
    while ((n = walk.nextNode())) {
      var p = n.parentNode && n.parentNode.nodeName;
      if (p !== 'SCRIPT' && p !== 'STYLE' && p !== 'TEXTAREA') { n.nodeValue = tr(n.nodeValue); }
    }
    Array.prototype.forEach.call((node || doc).querySelectorAll('[title], [aria-label], [placeholder], [alt], [data-tip]'), function (el) {
      ATTRS.forEach(function (a) { if (el.hasAttribute(a)) { el.setAttribute(a, tr(el.getAttribute(a))); } });
    });
    doc.title = tr(doc.title);
  };

  // Numbers as people write them in the page language.
  TMS.num = function (n) { return Number(n).toLocaleString(lang === 'en' ? 'en-US' : 'it-IT'); };
})(typeof window !== 'undefined' ? window : this);
