#!/usr/bin/env python3
"""STUDIOS1212-HIDE-UNREADY checks. Run from repo root: python3 tests/test_hide_unready.py"""
import json, os, re, subprocess, sys
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(R)
fails = []
def check(c, m):
    if not c: fails.append(m)
def rd(p): return open(p, encoding='utf-8', errors='replace').read()

served = []
for r, ds, fs in os.walk('.'):
    ds[:] = [d for d in ds if d not in ('.git', '_hidden', 'scripts', 'tests', 'vendor', 'node_modules')]
    for f in fs:
        if f.endswith(('.html', '.xml', '.txt', '.js', '.css', '.json')) and 'work/latarence' not in r and 'work/wham-studios' not in r:
            served.append(os.path.join(r, f))
# 1 no "channels" anywhere served (case-insensitive); the one allowed exception is a third-party headline cited on /portfolio/kitch
for p in served:
    for m in re.finditer(r'channels?', rd(p), re.I):
        if p in ('./portfolio/kitch/index.html', './vercel.json', './work/5am/5am.js'): continue  # 5am.js = the Web Audio API call getChannelData (not copy); kitch = cited third-party headline; vercel.json = the /channels 301 rule
        fails.append('channel word in ' + p)
        break
# 2 releases: Games only
rel = rd('releases/index.html')
check('id="games-group"' in rel and rel.count('class="wk-card"') == 3, 'releases lacks 3 games cards')
for bad in ['books-group', 'video-group', '/titles/', '/video', '/books', 'Novel', 'Comic series', 'Film', 'Animation']:
    check(bad not in rel, 'releases still has ' + bad)
r = subprocess.run([sys.executable, 'scripts/build_releases.py', '--check'])
check(r.returncode == 0, 'releases/index.html stale vs generator')
# 3 nav/footers: no Books/Video links anywhere served
for p in served:
    if p.endswith('.html'):
        s = rd(p)
        for bad in ('href="/books"', 'href="/video', 'href="/channels"', 'href="/titles'):
            check(bad not in s, '%s has %s' % (p, bad))
# 4 redirects + sitemap + robots
v = json.load(open('vercel.json'))
red = {x['source']: x for x in v['redirects']}
for src in ('/books', '/video', '/video/:path*', '/channels', '/titles', '/titles/:path*', '/_hidden/:path*'):
    check(src in red and red[src]['statusCode'] == 301 and red[src]['destination'].endswith('/releases'), 'redirect missing ' + src)
sm = rd('sitemap.xml')
for bad in ('/books', '/video', '/channels', '/titles'):
    check(bad not in sm, 'sitemap has ' + bad)
check('/releases' in sm and '/games' in sm, 'sitemap lost releases/games')
for d in ('books', 'video', 'channels', 'titles'):
    check(not os.path.exists(d), 'served dir still exists: ' + d)
check('_hidden' in rd('.vercelignore'), '.vercelignore missing _hidden')
# 5 hero + CTA + favicon retained
idx = rd('index.html')
check('See the releases' in idx and 'href="/work"' in idx and 'hero-cta' in idx, 'hero CTA lost')
check('<a href="/releases">Releases</a>' in idx and '<a href="/games">Games</a>' in idx, 'nav/footer releases+games missing')
check('#808a54' in rd('favicon.svg'), 'favicon not olive')
# 6 legal bodies byte-identical to base (git HEAD of the ported live commit, main portion only)
BASE = os.environ.get('LEGAL_BASE', 'live-fav')
def main_of(s):
    m = re.search(r'<main.*?</main>', s, re.S); return m.group(0) if m else s
for pg in ('terms', 'privacy', 'refunds'):
    try:
        old = subprocess.check_output(['git', 'show', '%s:%s/index.html' % (BASE, pg)]).decode('utf-8', 'replace')
    except Exception as e:
        fails.append('cannot read base for %s (%s)' % (pg, e)); continue
    check(main_of(old) == main_of(rd(pg + '/index.html')), pg + ' main text changed')
print('FAIL' if fails else 'OK', len(fails)); [print(' -', f) for f in fails]
sys.exit(1 if fails else 0)
