#!/usr/bin/env python3
"""Render /releases/index.html from _hidden/releases (template + section fragments + sections.json).
Only sections named in sections.json "visible" are rendered; the rest stay in _hidden/ so they return by editing one list.
Usage: python3 scripts/build_releases.py [--check]  (--check exits 1 if releases/index.html is stale)"""
import json, os, re, sys
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
H = os.path.join(R, '_hidden', 'releases')
cfg = json.load(open(os.path.join(H, 'sections.json')))
vis = cfg['visible']
t = open(os.path.join(H, 'template.html'), encoding='utf-8').read()
body = ''.join(open(os.path.join(H, n + '.html'), encoding='utf-8').read() for n in vis)
if len(vis) > 1:
    counts = {n: len(re.findall(r'class="wk-card"', open(os.path.join(H, n + '.html'), encoding='utf-8').read())) for n in vis}
    anchors = '    <span class="wk-t" id="all"></span>' + ''.join('<span class="wk-t" id="%s"></span>' % n for n in vis) + '\n'
    links = '<a href="#all" data-type="all">All <small>%d</small></a>' % sum(counts.values()) + ''.join(
        '<a href="#%s" data-type="%s">%s <small>%d</small></a>' % (n, n, cfg['labels'][n], counts[n]) for n in vis)
    controls = ('    <div class="wk-controls" hidden>\n      <nav class="wk-filters wk-types" aria-label="Kind of work">\n        '
                + links + '\n      </nav>\n    </div>\n')
else:
    anchors = controls = ''
t = t.replace('<!--ANCHORS-->\n', anchors).replace('<!--CONTROLS-->\n', controls).replace('<!--SECTIONS-->\n', body)
out = os.path.join(R, 'releases', 'index.html')
if '--check' in sys.argv:
    sys.exit(0 if open(out, encoding='utf-8').read() == t else 1)
open(out, 'w', encoding='utf-8').write(t)
print('releases rendered with sections:', vis)
