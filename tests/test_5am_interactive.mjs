// Real-browser test for /work/5am/. Usage (on a build host):
//   PW=/path/to/node_modules/playwright/index.mjs EXE=/path/to/chrome-headless-shell node tests/test_5am_interactive.mjs [outdir]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[2] || '/tmp/5am-shots'; mkdirSync(out, { recursive: true });
const { chromium } = await import(process.env.PW || 'playwright');
const PORT = 8765 + Math.floor(Math.random() * 200);
const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 900));
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const b = await chromium.launch({ executablePath: process.env.EXE || undefined, args: ['--autoplay-policy=user-gesture-required'] });
try {
  for (const [name, vp, mobile] of [['1440', { width: 1440, height: 900 }, false], ['390', { width: 390, height: 844 }, true]]) {
    const ctx = await b.newContext({ viewport: vp, hasTouch: mobile, isMobile: mobile });
    const p = await ctx.newPage(); const errs = [];
    p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); });
    p.on('pageerror', e => errs.push('pageerror ' + e.message));
    p.on('requestfailed', r => errs.push('requestfailed ' + r.url()));
    p.on('response', r => { if (r.status() >= 400) errs.push(r.status() + ' ' + r.url()); });
    await p.goto(`http://127.0.0.1:${PORT}/work/5am/index.html`, { waitUntil: 'networkidle' });
    const html = await p.content();
    ok(/<script[^>]+5am\.js/.test(html), `[${name}] page has <script>`);
    ok(await p.locator('video').count() === 0, `[${name}] no <video> on page`);
    const nWhite = await p.locator('.key.white').count(), nBlack = await p.locator('.key.black').count();
    ok(nWhite === (mobile ? 11 : 17) && nBlack > 0, `[${name}] keys present (${nWhite} white, ${nBlack} black)`);
    ok(await p.evaluate(() => window.__5am.audio) === 'none', `[${name}] no AudioContext before a gesture`);
    await p.screenshot({ path: `${out}/before-${name}.png` });
    if (!mobile) {
      await p.keyboard.down('a'); await p.keyboard.down('w'); await p.keyboard.down('g');
      await p.waitForTimeout(150);
      ok(await p.locator('.key[data-note="C4"].pressed').count() === 1, '[1440] A key presses C4 (pressed class)');
      ok(await p.locator('.key[data-note="C#4"].pressed').count() === 1, '[1440] W key presses C#4');
      ok(await p.locator('.key[data-note="G4"].pressed').count() === 1, '[1440] G key presses G4');
      ok(await p.locator('#tkCur').innerText() === 'G', '[1440] ticker shows G');
      await p.screenshot({ path: `${out}/after-keys-${name}.png` });
      await p.keyboard.up('a'); await p.keyboard.up('w'); await p.keyboard.up('g');
      await p.waitForTimeout(100);
      ok(await p.locator('.key.pressed').count() === 0, '[1440] keys release on keyup');
      // mouse
      const k = p.locator('.key.white[data-note="E5"]'); const bb = await k.boundingBox();
      await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height * 0.8); await p.mouse.down();
      ok(await p.locator('.key[data-note="E5"].pressed').count() === 1, '[1440] mouse down presses E5');
      await p.mouse.up();
      // focus + Enter
      await p.locator('.key[data-note="C4"]').focus(); await p.keyboard.press('ArrowRight');
      ok(await p.evaluate(() => document.activeElement.dataset.note) === 'C#4', '[1440] arrow keys move focus (pitch order)');
    } else {
      const k = p.locator('.key.white[data-note="G4"]'); const bb = await k.boundingBox();
      await p.touchscreen.tap(bb.x + bb.width / 2, bb.y + bb.height * 0.75);
      ok(await p.evaluate(() => window.__5am.played.includes('G4')), '[390] tap plays G4');
    }
    ok(['running', 'suspended'].includes(await p.evaluate(() => window.__5am.audio)), `[${name}] AudioContext created after first gesture: ` + await p.evaluate(() => window.__5am.audio));
    await p.waitForTimeout(250);
    console.log(`[${name}] audio log:`, JSON.stringify(await p.evaluate(() => window.__5am.log)));
    // badge, icons, corners
    const ph0 = await p.evaluate(() => window.__5am.phase);
    await p.click('#badge'); await p.waitForTimeout(80);
    ok(await p.evaluate(() => window.__5am.badgeClicks) === 1, `[${name}] badge click handled (sky advanced ${ph0.toFixed(2)} -> ${(await p.evaluate(() => window.__5am.phase)).toFixed(2)})`);
    await p.click('.stream >> nth=1'); await p.click('[data-act="dates"]'); await p.click('[data-act="shop"]'); await p.click('[data-act="music"]');
    await p.click('#beatsBtn'); ok(await p.getAttribute('#beatsBtn', 'aria-pressed') === 'true', `[${name}] Beats toggles on`);
    await p.waitForTimeout(500); await p.click('#beatsBtn'); ok(await p.getAttribute('#beatsBtn', 'aria-pressed') === 'false', `[${name}] Beats toggles off`);
    // layout: no horizontal scroll, piano inside viewport
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `[${name}] no horizontal scroll`);
    const pb = await p.locator('#piano').boundingBox();
    ok(pb.x >= -2 && pb.x + pb.width <= vp.width + 2, `[${name}] piano within viewport (${Math.round(pb.x)}..${Math.round(pb.x + pb.width)})`);
    await p.waitForTimeout(600);
    await p.screenshot({ path: `${out}/after-${name}.png` });
    ok(errs.length === 0, `[${name}] no console errors/warnings` + (errs.length ? ': ' + errs.join(' | ') : ''));
    await ctx.close();
  }
} finally { await b.close(); srv.kill(); }
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
