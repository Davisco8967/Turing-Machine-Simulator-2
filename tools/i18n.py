#!/usr/bin/env python3
"""Build the English pages of the site from the Italian ones.

The Italian page is the source. Every piece of text in it (an element with
text of its own, plus the attributes people read: alt, aria-label, title,
placeholder and the meta descriptions) is looked up in i18n/en.json and
replaced with its English version. Links are then fixed for the new folder:
pages that have an English version point to it, everything else (assets,
apps, other pages) points back to the original file.

    python3 tools/i18n.py extract index.html     list the texts of a page
    python3 tools/i18n.py check                  list the texts without a translation
    python3 tools/i18n.py build                  write every English page

Elements with translate="no" are left as they are. An entry whose English
text is "=" stays in Italian on purpose (names, code).
"""
import json
import os
import posixpath
import re
import sys
from html.parser import HTMLParser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TABLE = os.path.join(ROOT, 'i18n', 'en.json')

VOID = {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'}
RAW = {'script', 'style'}
ATTRS = ('alt', 'aria-label', 'title', 'placeholder', 'data-tip', 'data-label', 'data-cursor')
META = {'description', 'og:title', 'og:description', 'og:image:alt', 'twitter:title', 'twitter:description', 'twitter:image:alt'}
LETTERS = re.compile(r'[A-Za-zÀ-ÿ]')


class Scan(HTMLParser):
    """Finds the spans of the texts to translate in the source."""

    def __init__(self, src):
        super().__init__(convert_charrefs=True)
        self.src = src
        self.lines = [0]
        for m in re.finditer('\n', src):
            self.lines.append(m.end())
        self.stack = []      # [tag, inner_start, has_text, skip]
        self.units = []      # (start, end)
        self.attrs = []      # (start, end) of attribute values
        self.feed(src)
        self.close()

    def at(self):
        line, col = self.getpos()
        return self.lines[line - 1] + col

    def skipping(self):
        return any(e[3] for e in self.stack)

    def tag_attrs(self, tag, attrs, start, raw):
        if self.skipping() or dict(attrs).get('translate') == 'no':
            return
        names = list(ATTRS)
        a = dict(attrs)
        if tag == 'meta' and (a.get('name') in META or a.get('property') in META):
            names.append('content')
        for name in names:
            m = re.search(r'\s' + re.escape(name) + r'="([^"]*)"', raw)
            if m and LETTERS.search(m.group(1)):
                self.attrs.append((start + m.start(1), start + m.end(1)))

    def handle_starttag(self, tag, attrs):
        start = self.at()
        raw = self.get_starttag_text()
        self.tag_attrs(tag, attrs, start, raw)
        if tag in VOID:
            return
        skip = dict(attrs).get('translate') == 'no'
        self.stack.append([tag, start + len(raw), False, skip])

    def handle_startendtag(self, tag, attrs):
        start = self.at()
        self.tag_attrs(tag, attrs, start, self.get_starttag_text())

    def handle_endtag(self, tag):
        end = self.at()
        if not any(e[0] == tag for e in self.stack):
            return
        while self.stack:
            e = self.stack.pop()
            if e[0] == tag:
                if e[2] and not e[3] and not self.skipping():
                    self.units.append((e[1], end))
                return

    def handle_data(self, data):
        if self.stack and data.strip() and self.stack[-1][0] not in RAW and LETTERS.search(data):
            self.stack[-1][2] = True


def spans(src):
    s = Scan(src)
    units = sorted(s.units)
    top = []
    for a, b in units:
        if top and a >= top[-1][0] and b <= top[-1][1]:
            continue
        top.append((a, b))
    inside = lambda p: any(a <= p < b for a, b in top)
    attrs = [(a, b) for a, b in s.attrs if not inside(a)]
    return sorted(top + attrs)


def config():
    with open(TABLE, encoding='utf-8') as f:
        return json.load(f)


def page_path(p):
    p = posixpath.normpath(p) if p else '.'
    if p in ('.', ''):
        return 'index.html'
    if p.endswith('/index.html') or p == 'index.html':
        return p
    if not posixpath.splitext(p)[1]:
        return p + '/index.html'
    return p


def link_to(from_page, target_page, keep_slash):
    rel = posixpath.relpath(target_page, posixpath.dirname(from_page) or '.')
    if keep_slash and (rel == 'index.html' or rel.endswith('/index.html')):
        rel = rel[:-len('index.html')] or './'
    return rel


def fix_url(url, it_page, en_page, cfg):
    if not url or url.startswith(('#', 'mailto:', 'tel:', 'data:', 'javascript:', '//')):
        return url
    base, sep, frag = url.partition('#')
    if re.match(r'https?://', base):
        mapped = cfg.get('urls', {}).get(base)
        return (mapped + sep + frag) if mapped else url
    q = ''
    if '?' in base:
        base, q = base.split('?', 1)
        q = '?' + q
    resolved = posixpath.normpath(posixpath.join(posixpath.dirname(it_page), base or posixpath.basename(it_page)))
    pages = cfg['pages']
    target = page_path(resolved)
    keep_slash = base == '' or base.endswith('/') or base in ('.', './', '..')
    if target in pages:
        out = link_to(en_page, pages[target], keep_slash) if base else ''
    else:
        if resolved.startswith('..'):
            return url
        out = link_to(en_page, resolved if not keep_slash else target, keep_slash)
        if base.endswith('/') and not out.endswith('/'):
            out += '/'
        # apps that pick their language from the address (e.g. "app/": "lang=en")
        for prefix, extra in cfg.get('query', {}).items():
            if target == page_path(prefix.rstrip('/')) and 'lang=' not in q:
                q = (q + '&' if q else '?') + extra
    return out + q + sep + frag


def build_page(it_page, en_page, cfg, missing):
    with open(os.path.join(ROOT, it_page), encoding='utf-8') as f:
        src = f.read()
    text = cfg['text']
    out = []
    last = 0
    for a, b in spans(src):
        key = src[a:b]
        val = text.get(key.strip())
        if val is None:
            missing.append((it_page, key.strip()))
            val = key
        elif val == '=':
            val = key
        else:
            lead = key[:len(key) - len(key.lstrip())]
            tail = key[len(key.rstrip()):]
            val = lead + val + tail
        out.append(src[last:a])
        out.append(val)
        last = b
    out.append(src[last:])
    doc = ''.join(out)

    doc = re.sub(r'(<html[^>]*\slang=")it"', r'\1en"', doc, count=1)
    doc = doc.replace('content="it_IT"', 'content="en_US"')

    it_href = link_to(en_page, it_page, True)

    def switch(m):
        tag = m.group(0)
        tag = re.sub(r'href="[^"]*"', 'href="' + it_href + '"', tag)
        tag = tag.replace('hreflang="en"', 'hreflang="it"').replace('lang="en"', 'lang="it"')
        tag = re.sub(r'aria-label="[^"]*"', 'aria-label="Versione italiana"', tag)
        return tag

    doc = re.sub(r'<a [^>]*data-lang-switch[^>]*>', switch, doc)
    doc = re.sub(r'(<a [^>]*data-lang-switch[^>]*>)(\s*)EN(\s*)</a>', r'\1\2IT\3</a>', doc)
    doc = re.sub(r'(<script data-lang-pref) data-alt-lang="en" data-alt="[^"]*"',
                 r'\1 data-alt-lang="it" data-alt="' + it_href + '"', doc)

    def attr(m):
        tag = m.group(0)
        if 'hreflang=' in tag or 'data-lang-switch' in tag or 'data-lang-pref' in tag:
            return tag
        def one(am):
            return am.group(1) + fix_url(am.group(2), it_page, en_page, cfg) + am.group(3)
        tag = re.sub(r'(\s(?:href|src|poster|data-src|action)=")([^"]*)(")', one, tag)
        def srcset(am):
            parts = []
            for item in am.group(2).split(','):
                bits = item.strip().split(None, 1)
                if bits:
                    bits[0] = fix_url(bits[0], it_page, en_page, cfg)
                    parts.append(' '.join(bits))
            return am.group(1) + ', '.join(parts) + am.group(3)
        tag = re.sub(r'(\ssrcset=")([^"]*)(")', srcset, tag)
        if re.search(r'property="og:url"|name="twitter:url"', tag):
            tag = re.sub(r'(\scontent=")([^"]*)(")', one, tag)
        return tag

    doc = re.sub(r'<[a-zA-Z][^<>]*>', attr, doc)

    dest = os.path.join(ROOT, en_page)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    with open(dest, 'w', encoding='utf-8') as f:
        f.write(doc)
    return dest


def untranslated(cfg):
    keys = []
    for it_page in cfg['pages']:
        with open(os.path.join(ROOT, it_page), encoding='utf-8') as f:
            src = f.read()
        for a, b in spans(src):
            k = src[a:b].strip()
            if k not in cfg['text'] and k not in keys:
                keys.append(k)
    return keys


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'build'
    if cmd == 'extract':
        with open(sys.argv[2], encoding='utf-8') as f:
            src = f.read()
        for i, (a, b) in enumerate(spans(src), 1):
            print('### %d' % i)
            print(src[a:b].strip())
        return
    if cmd == 'missing':
        # numbered list of the texts that still have no translation
        for i, k in enumerate(untranslated(config()), 1):
            print('### %d' % i)
            print(k)
        return
    if cmd == 'merge':
        # merge a numbered file of translations (same numbers as "missing")
        cfg = config()
        keys = untranslated(cfg)
        with open(sys.argv[2], encoding='utf-8') as f:
            parts = re.split(r'^### (\d+)\n', f.read(), flags=re.M)
        got = {int(parts[i]): parts[i + 1].strip() for i in range(1, len(parts), 2)}
        for i, k in enumerate(keys, 1):
            if i in got:
                cfg['text'][k] = got[i]
        with open(TABLE, 'w', encoding='utf-8') as f:
            json.dump(cfg, f, ensure_ascii=False, indent=1)
            f.write('\n')
        print('merged', len(got), 'of', len(keys), '; still missing:', [i for i in range(1, len(keys) + 1) if i not in got])
        return
    cfg = config()
    missing = []
    for it_page, en_page in cfg['pages'].items():
        print('wrote', os.path.relpath(build_page(it_page, en_page, cfg, missing), ROOT))
    if missing:
        print('\n%d texts have no translation:' % len(missing))
        for p, k in missing:
            print(' ', p, '|', k[:100].replace('\n', ' '))
        sys.exit(1 if cmd == 'check' else 0)


if __name__ == '__main__':
    main()
