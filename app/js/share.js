/* Sharing: the program travels in the link itself (#p=...), compressed and
   encoded in base64url, so nothing is stored on a server. */
(function () {
  'use strict';
  var TMS = window.TMS = window.TMS || {};
  var T = TMS.T || function (s) { return s; };

  function toB64url(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i += 0x8000) {
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function fromB64url(text) {
    var s = text.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) { s += '='; }
    var bin = atob(s);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) { out[i] = bin.charCodeAt(i); }
    return out;
  }

  function pipe(bytes, stream) {
    var blob = new Blob([bytes]);
    return new Response(blob.stream().pipeThrough(stream)).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }

  var canCompress = typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';

  /* data: { name, code, inputs, tests, caseSensitive, exercise } → Promise<string> */
  function encode(data) {
    var json = JSON.stringify(Object.assign({ v: 1 }, data));
    var bytes = new TextEncoder().encode(json);
    if (!canCompress) { return Promise.resolve('j' + toB64url(bytes)); }
    return pipe(bytes, new CompressionStream('deflate-raw')).then(function (z) { return 'z' + toB64url(z); });
  }

  function decode(text) {
    try {
      var kind = text.charAt(0);
      var bytes = fromB64url(text.slice(1));
      var p = kind === 'z' ? pipe(bytes, new DecompressionStream('deflate-raw')) : Promise.resolve(bytes);
      return p.then(function (b) {
        var data = JSON.parse(new TextDecoder().decode(b));
        if (!data || typeof data.code !== 'string') { throw new Error(T('dati non validi')); }
        return data;
      });
    } catch (e) {
      return Promise.reject(e);
    }
  }

  function link(token) {
    var base = location.href.split('#')[0];
    return base + '#p=' + token;
  }

  /* Reads the shared program from the address, if any. */
  function fromLocation() {
    var m = /[#&]p=([A-Za-z0-9_-]+)/.exec(location.hash);
    if (!m) { return null; }
    return decode(m[1]);
  }

  /* QR code as SVG markup (dark modules on white), or null when too long. */
  function qrSvg(text) {
    if (typeof window.qrcode !== 'function' || text.length > 2300) { return null; }
    try {
      var qr = window.qrcode(0, 'L');
      qr.addData(text);
      qr.make();
      var n = qr.getModuleCount();
      var path = '';
      for (var r = 0; r < n; r++) {
        for (var c = 0; c < n; c++) {
          if (qr.isDark(r, c)) { path += 'M' + c + ' ' + r + 'h1v1h-1z'; }
        }
      }
      return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 ' + (n + 4) + ' ' + (n + 4) + '" shape-rendering="crispEdges"><rect x="-2" y="-2" width="' + (n + 4) + '" height="' + (n + 4) + '" fill="#fff"/><path d="' + path + '" fill="#06130D"/></svg>';
    } catch (e) {
      return null;
    }
  }

  TMS.share = { encode: encode, decode: decode, link: link, fromLocation: fromLocation, qrSvg: qrSvg };
})();
