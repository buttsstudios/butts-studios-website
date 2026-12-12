/* 5AM landing page: playable piano. Web Audio synthesis only (no samples, no external files). */
(function () {
  'use strict';
  var NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var WHITE_STEPS = [0, 2, 4, 5, 7, 9, 11];
  var BLACK_AFTER = { 0: 1, 2: 3, 5: 6, 7: 8, 9: 10 }; // white semitone -> black semitone
  var WIDE_WHITES = 17, NARROW_WHITES = 11; // C4..E6 and C4..F5
  var KEYMAP = { a: 'C4', w: 'C#4', s: 'D4', e: 'D#4', d: 'E4', f: 'F4', t: 'F#4', g: 'G4', y: 'G#4', h: 'A4', u: 'A#4', j: 'B4',
                 k: 'C5', o: 'C#5', l: 'D5', p: 'D#5', ';': 'E5', "'": 'F5' };
  var dbg = window.__5am = { log: [], audio: 'none', played: [] };
  function log(m) { dbg.log.push(m); }

  // ---------- notes ----------
  function midi(name) { var m = /^([A-G]#?)(\d)$/.exec(name); return NAMES.indexOf(m[1]) + 12 * (+m[2] + 1); }
  function freq(name) { return 440 * Math.pow(2, (midi(name) - 69) / 12); }
  function noteName(m) { return NAMES[m % 12] + (Math.floor(m / 12) - 1); }

  // ---------- audio ----------
  var ctx = null, master = null, beatTimer = null, unlocked = false;
  function ensureAudio() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { return null; }
    if (!ctx) {
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = 0.55;
      var comp = ctx.createDynamicsCompressor();
      master.connect(comp); comp.connect(ctx.destination);
      dbg.audio = ctx.state; log('AudioContext created: ' + ctx.state);
      ctx.onstatechange = function () { dbg.audio = ctx.state; log('AudioContext state: ' + ctx.state); };
    }
    if (ctx.state === 'suspended') { ctx.resume().then(function () { dbg.audio = ctx.state; log('AudioContext resumed'); }, function () {}); }
    unlocked = true;
    return ctx;
  }
  // unlock on the first user gesture of any kind
  ['pointerdown', 'keydown', 'touchend'].forEach(function (ev) {
    window.addEventListener(ev, function () { if (!unlocked) { ensureAudio(); } }, { passive: true, capture: true });
  });

  function voice(f, t0, opts) {
    opts = opts || {};
    var vol = opts.vol == null ? 0.5 : opts.vol, bright = opts.bright || 1;
    var out = ctx.createGain(); out.gain.value = 1; out.connect(master);
    var env = ctx.createGain(); env.connect(out);
    var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.4;
    lp.frequency.setValueAtTime(Math.min(9000, f * 9 * bright), t0);
    lp.frequency.exponentialRampToValueAtTime(Math.max(500, f * 2.2), t0 + 1.4);
    lp.connect(env);
    var parts = [['triangle', 1, 1], ['sine', 2, 0.32], ['sine', 3, 0.12], ['sine', 4, 0.05]], oscs = [];
    parts.forEach(function (p) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = p[0]; o.frequency.value = f * p[1]; o.detune.value = (Math.random() - 0.5) * 4;
      g.gain.value = p[2] / 1.5; o.connect(g); g.connect(lp); o.start(t0); oscs.push(o);
    });
    var dur = opts.dur || 3.2;
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(vol, t0 + 0.006);
    env.gain.exponentialRampToValueAtTime(vol * 0.36, t0 + 0.4);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    var stopAt = t0 + dur + 0.1;
    oscs.forEach(function (o) { o.stop(stopAt); });
    return {
      release: function () {
        var t = ctx.currentTime;
        out.gain.cancelScheduledValues(t); out.gain.setValueAtTime(out.gain.value, t);
        out.gain.setTargetAtTime(0, t, 0.09);
        oscs.forEach(function (o) { try { o.stop(t + 0.7); } catch (e) {} });
      }
    };
  }

  var held = {}; // note -> voice
  function soundOn(note, opts) {
    var c = ensureAudio(); if (!c) { return; }
    if (held[note]) { held[note].release(); }
    held[note] = voice(freq(note), c.currentTime + 0.001, opts);
  }
  function soundOff(note) { if (held[note]) { held[note].release(); delete held[note]; } }

  // ---------- keyboard build ----------
  var piano = document.getElementById('piano');
  var keyEls = {}, order = [];
  var mqNarrow = window.matchMedia('(max-width: 600px)');

  function mk(note, kind) {
    var el = document.createElement('button');
    el.type = 'button'; el.className = 'key ' + kind; el.dataset.note = note;
    el.setAttribute('aria-label', note.replace('#', ' sharp'));
    el.setAttribute('aria-pressed', 'false');
    keyEls[note] = el; return el;
  }
  function build() {
    var count = mqNarrow.matches ? NARROW_WHITES : WIDE_WHITES;
    piano.innerHTML = ''; keyEls = {}; order = [];
    var unit = 100 / count, bw = unit * 0.62;
    var whites = [], blacks = [];
    for (var i = 0; i < count; i++) {
      var oct = 4 + Math.floor(i / 7), step = WHITE_STEPS[i % 7];
      var m = 12 * (oct + 1) + step;
      whites.push({ m: m, i: i });
      if (BLACK_AFTER[step] && i + 1 < count) { blacks.push({ m: m + 1, left: (i + 1) * unit - bw / 2 }); }
    }
    whites.forEach(function (w) {
      var el = mk(noteName(w.m), 'white'); el.style.left = (w.i * unit) + '%'; el.style.width = unit + '%';
      piano.appendChild(el);
    });
    blacks.forEach(function (b) {
      var el = mk(noteName(b.m), 'black'); el.style.left = b.left + '%'; el.style.width = bw + '%';
      piano.appendChild(el);
    });
    // reading order for arrow-key focus movement: by pitch
    order = Object.keys(keyEls).sort(function (a, b) { return midi(a) - midi(b); });
    order.forEach(function (n, idx) { keyEls[n].tabIndex = idx === 0 ? 0 : -1; });
  }
  build();
  if (mqNarrow.addEventListener) { mqNarrow.addEventListener('change', build); } else { mqNarrow.addListener(build); }

  // ---------- ticker ----------
  var tkPrev = document.getElementById('tkPrev'), tkCur = document.getElementById('tkCur'), tkSr = document.getElementById('tkSr');
  function ticker(note) {
    var letter = note.replace(/\d/, '');
    tkPrev.textContent = tkCur.textContent;
    tkCur.textContent = letter; tkSr.textContent = 'Note ' + letter.replace('#', ' sharp');
    tkCur.classList.remove('bump'); void tkCur.offsetWidth; tkCur.classList.add('bump');
  }

  // ---------- press / release ----------
  var down = {}; // note -> number of sources holding it
  function press(note) {
    var el = keyEls[note];
    down[note] = (down[note] || 0) + 1;
    if (down[note] > 1) { return; }
    if (el) { el.classList.add('pressed'); el.setAttribute('aria-pressed', 'true'); }
    soundOn(note); ticker(note); dbg.played.push(note); nudgeSky();
  }
  function release(note) {
    if (!down[note]) { return; }
    down[note]--; if (down[note] > 0) { return; }
    delete down[note];
    var el = keyEls[note];
    if (el) { el.classList.remove('pressed'); el.setAttribute('aria-pressed', 'false'); }
    soundOff(note);
  }
  function strike(note, ms, vol) { // scripted note: visual press + sound for ms
    var el = keyEls[note];
    if (el) { el.classList.add('pressed'); }
    soundOn(note, { vol: vol || 0.4 }); ticker(note);
    setTimeout(function () { if (el && !down[note]) { el.classList.remove('pressed'); } soundOff(note); }, ms || 350);
  }

  // pointer: mouse, touch and pen, with slide-across (glissando)
  var ptr = {}; // pointerId -> note
  function keyAt(x, y) { var el = document.elementFromPoint(x, y); return el && el.closest ? el.closest('.key') : null; }
  piano.addEventListener('pointerdown', function (e) {
    var k = e.target.closest('.key'); if (!k) { return; }
    e.preventDefault();
    try { k.releasePointerCapture(e.pointerId); } catch (x) {}
    ensureAudio();
    ptr[e.pointerId] = k.dataset.note; press(k.dataset.note);
  });
  piano.addEventListener('pointermove', function (e) {
    if (!(e.pointerId in ptr)) { return; }
    var k = keyAt(e.clientX, e.clientY), cur = ptr[e.pointerId];
    if (k && k.dataset.note !== cur) { release(cur); ptr[e.pointerId] = k.dataset.note; press(k.dataset.note); }
    else if (!k) { release(cur); delete ptr[e.pointerId]; }
  });
  function pend(e) { if (e.pointerId in ptr) { release(ptr[e.pointerId]); delete ptr[e.pointerId]; } }
  window.addEventListener('pointerup', pend); window.addEventListener('pointercancel', pend);
  piano.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  // computer keyboard
  var heldKeys = {};
  window.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) { return; }
    var t = e.target, onKey = t && t.classList && t.classList.contains('key');
    var k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (KEYMAP[k]) {
      e.preventDefault(); if (e.repeat || heldKeys[k]) { return; }
      heldKeys[k] = KEYMAP[k]; press(KEYMAP[k]); return;
    }
    if (onKey) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (!e.repeat && !heldKeys['_f' + t.dataset.note]) { heldKeys['_f' + t.dataset.note] = t.dataset.note; press(t.dataset.note); }
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        var i = order.indexOf(t.dataset.note);
        i = e.key === 'Home' ? 0 : e.key === 'End' ? order.length - 1 : Math.max(0, Math.min(order.length - 1, i + (e.key === 'ArrowRight' ? 1 : -1)));
        order.forEach(function (n) { keyEls[n].tabIndex = -1; });
        keyEls[order[i]].tabIndex = 0; keyEls[order[i]].focus();
      }
    }
  });
  window.addEventListener('keyup', function (e) {
    var k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (heldKeys[k]) { release(heldKeys[k]); delete heldKeys[k]; }
    var t = e.target;
    if ((e.key === 'Enter' || e.key === ' ') && t && t.dataset && heldKeys['_f' + t.dataset.note]) { release(t.dataset.note); delete heldKeys['_f' + t.dataset.note]; }
  });
  window.addEventListener('blur', function () {
    Object.keys(heldKeys).forEach(function (k) { var n = heldKeys[k]; delete heldKeys[k]; release(n); });
    Object.keys(ptr).forEach(function (id) { var n = ptr[id]; delete ptr[id]; release(n); });
  });

  // ---------- sunrise badge ----------
  var skyTop = document.getElementById('skyTop'), skyBot = document.getElementById('skyBot'), sun = document.getElementById('sun');
  var badge = document.getElementById('badge');
  // p: 0 dawn terracotta -> night -> sunrise -> day -> sunset -> back (as in the 2021 recording)
  var KF = [
    [0.00, '#b4563f', '#c4694f', -40, 150],
    [0.12, '#6e4a5a', '#7e5a82', -40, 150],
    [0.26, '#1c2d44', '#2f5764', -40, 150],
    [0.40, '#16213a', '#2a3550', 14, 150],
    [0.52, '#3f5e98', '#62749f', 50, 150],
    [0.66, '#5d82c9', '#9fb4e6', 52, 146],
    [0.80, '#6e92bf', '#a6bfb0', 100, 125],
    [0.90, '#a8695a', '#c0795f', 128, 170],
    [1.00, '#b4563f', '#c4694f', -40, 150]
  ];
  function hex(c) { return [1, 3, 5].map(function (i) { return parseInt(c.substr(i, 2), 16); }); }
  function mix(a, b, f) { var A = hex(a), B = hex(b); return 'rgb(' + A.map(function (v, i) { return Math.round(v + (B[i] - v) * f); }).join(',') + ')'; }
  var phase = 0, reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches, PERIOD = 22000, last = 0;
  function paint() {
    var p = ((phase % 1) + 1) % 1, i = 0;
    while (i < KF.length - 2 && p > KF[i + 1][0]) { i++; }
    var a = KF[i], b = KF[i + 1], f = (p - a[0]) / (b[0] - a[0]);
    skyTop.setAttribute('stop-color', mix(a[1], b[1], f)); skyBot.setAttribute('stop-color', mix(a[2], b[2], f));
    sun.setAttribute('cy', (a[3] + (b[3] - a[3]) * f).toFixed(1)); sun.setAttribute('cx', (a[4] + (b[4] - a[4]) * f).toFixed(1));
    dbg.phase = p;
  }
  function tick(ts) { if (last) { phase += (ts - last) / PERIOD; } last = ts; paint(); requestAnimationFrame(tick); }
  function nudgeSky() { if (reduced) { phase += 0.02; paint(); } }
  paint(); if (!reduced) { requestAnimationFrame(tick); }

  var CHORDS = [['C4', 'E4', 'G4', 'B4'], ['A4', 'C5', 'E5', 'G5'], ['F4', 'A4', 'C5', 'E5'], ['G4', 'B4', 'D5', 'F5']], chordIx = 0;
  badge.addEventListener('click', function () {
    ensureAudio();
    phase += 0.25; paint();
    badge.classList.add('pulse'); setTimeout(function () { badge.classList.remove('pulse'); }, 160);
    var ch = CHORDS[chordIx++ % CHORDS.length];
    ch.forEach(function (n, i) { setTimeout(function () { strike(n, 900, 0.3); }, i * 55); });
    dbg.badgeClicks = (dbg.badgeClicks || 0) + 1;
  });

  // ---------- streaming icons ----------
  Array.prototype.forEach.call(document.querySelectorAll('.stream'), function (b) {
    b.addEventListener('click', function () {
      ensureAudio(); strike(b.dataset.note, 700, 0.4);
      b.classList.remove('flash'); void b.offsetWidth; b.classList.add('flash');
    });
  });

  // ---------- corner links ----------
  function seq(list, gap, len) { list.forEach(function (n, i) { setTimeout(function () { strike(n, len || 380); }, i * gap); }); }
  function flash(btn) { btn.classList.remove('flash'); void btn.offsetWidth; btn.classList.add('flash'); }
  var beatsOn = false, step = 0;
  function noise(t, dur, f, vol, type) {
    var len = Math.max(1, Math.floor(ctx.sampleRate * dur)), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) { d[i] = (Math.random() * 2 - 1) * (1 - i / len); }
    var s = ctx.createBufferSource(); s.buffer = buf;
    var bp = ctx.createBiquadFilter(); bp.type = type || 'highpass'; bp.frequency.value = f;
    var g = ctx.createGain(); g.gain.value = vol; s.connect(bp); bp.connect(g); g.connect(master); s.start(t);
  }
  function kick(t) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.3);
  }
  function beatStep() {
    if (!ctx) { return; }
    var t = ctx.currentTime + 0.02, s = step % 16;
    if (s === 0 || s === 6 || s === 10) { kick(t); }
    if (s === 4 || s === 12) { noise(t, 0.16, 1800, 0.5, 'bandpass'); }
    if (s % 2 === 0) { noise(t, 0.04, 7000, 0.18); }
    step++;
  }
  function setBeats(on) {
    var btn = document.getElementById('beatsBtn');
    beatsOn = on; btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', String(on));
    clearInterval(beatTimer); beatTimer = null;
    if (on) { ensureAudio(); step = 0; beatTimer = setInterval(beatStep, 60000 / 92 / 4); }
    dbg.beats = on;
  }
  var MELODY = ['E4', 'G4', 'A4', 'C5', 'B4', 'G4', 'E4', 'D4', 'E4', 'G4', 'C5', 'E5', 'D5', 'C5', 'A4', 'G4'];
  Array.prototype.forEach.call(document.querySelectorAll('.corner-btn'), function (b) {
    b.addEventListener('click', function () {
      ensureAudio(); var a = b.dataset.act;
      if (a === 'beats') { setBeats(!beatsOn); return; }
      flash(b);
      if (a === 'music') { seq(MELODY, 210, 320); }
      else if (a === 'dates') { seq(['C5', 'C5', 'C5', 'C5', 'C5'], 260, 200); } // five chimes: 5 AM
      else if (a === 'shop') { seq(['E5', 'A5'], 110, 420); }
    });
  });
})();
