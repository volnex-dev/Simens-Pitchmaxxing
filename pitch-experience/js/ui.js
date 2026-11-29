/* ═══════════════════════════════════════════════════════════════
   ui.js — Boot, Typo-Effekte, HUD, Telemetrie, Minimap, Holo-Labels,
   Sound. Kein Three.js hier.
   ═══════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ── Typografie zerlegen (für Buchstaben-Choreografie) ────── */
  function splitChars(el) {
    if (el._chars) return el._chars;
    const out = [];
    const frag = document.createDocumentFragment();
    Array.from(el.childNodes).forEach(node => {
      if (node.nodeName === 'BR') { frag.appendChild(document.createElement('br')); return; }
      const txt = node.textContent || '';
      const line = document.createElement('span');
      line.className = 'ln';
      line.style.display = 'inline-block';
      line.style.whiteSpace = 'pre';
      Array.from(txt).forEach(c => {
        const s = document.createElement('span');
        s.className = 'ch';
        s.style.display = 'inline-block';
        s.style.willChange = 'transform,opacity';
        s.textContent = c === ' ' ? '\u00A0' : c;
        line.appendChild(s);
        out.push(s);
      });
      frag.appendChild(line);
    });
    el.innerHTML = '';
    el.appendChild(frag);
    el._chars = out;
    return out;
  }

  /* ── Scramble-Decode für Mono-Zeilen ───────────────────────── */
  const GLYPHS = '01ABCDEFGHJKLMNPRSTUVWXYZ#%*/<>+=';
  function decode(el, done) {
    const target = el._target || (el._target = el.textContent);
    if (reduced) { el.textContent = target; if (done) done(); return; }
    const n = target.length;
    let frame = 0;
    const total = 26;
    clearInterval(el._iv);
    el._iv = setInterval(() => {
      frame++;
      const revealed = Math.floor((frame / total) * n);
      let s = '';
      for (let i = 0; i < n; i++) {
        if (i < revealed || target[i] === ' ') s += target[i];
        else s += GLYPHS[(Math.random() * GLYPHS.length) | 0];
      }
      el.textContent = s;
      if (frame >= total) { clearInterval(el._iv); el.textContent = target; if (done) done(); }
    }, 34);
  }

  /* ── HUD: Rail, Dock, Counter ──────────────────────────────── */
  let scenes = [], active = -1, railItems = [];
  const progFill = $('#prog-fill'), counter = $('#counter');

  function buildRail(list) {
    scenes = list;
    const rail = $('#rail');
    rail.innerHTML = '';
    railItems = list.map((s, i) => {
      const b = document.createElement('button');
      b.className = 'rail-i';
      b.title = `${String(i + 1).padStart(2, '0')} ${s.title}`;
      b.innerHTML = `<span class="rd"></span>`;
      b.addEventListener('click', () => hooks.nav && hooks.nav(i));
      rail.appendChild(b);
      return b;
    });
  }

  function setActive(i, total) {
    if (i === active) return;
    if (active >= 0 && railItems[active]) railItems[active].classList.add('seen');
    active = i;
    railItems.forEach((r, k) => r.classList.toggle('on', k === i));
    if (counter) counter.textContent = `${String(i + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
  }

  function setProgress(p) { if (progFill) progFill.style.width = (p * 100).toFixed(2) + '%'; }

  /* ── Telemetrie ────────────────────────────────────────────── */
  const tele = {
    temp: $('#t-temp'), smoke: $('#t-smoke'), o2: $('#t-o2'), co2: $('#t-co2'),
    dose: $('#t-dose'), occ: $('#t-occ')
  };
  const shown = { temp: 23.4, smoke: 0.1, o2: 20.9, co2: 420, dose: 0, occ: 1 };
  function updateTele(t2, dt) {
    if (!tele.temp) return;              // Telemetrie im Pitch entfernt
    for (const k in shown) shown[k] = lerp(shown[k], t2[k], Math.min(1, dt * 3.2));
    tele.temp.textContent = shown.temp.toFixed(1);
    tele.smoke.textContent = shown.smoke.toFixed(2);
    tele.o2.textContent = shown.o2.toFixed(1);
    tele.co2.textContent = Math.round(shown.co2);
    tele.dose.textContent = shown.dose.toFixed(2);
    tele.occ.textContent = shown.occ.toFixed(0);
    const row = (el, hot) => el.parentElement.classList.toggle('hot', hot);
    row(tele.temp, shown.temp > 160);
    row(tele.smoke, shown.smoke > 1.2);
    row(tele.o2, shown.o2 < 17);
    row(tele.co2, shown.co2 > 1800);
    row(tele.dose, shown.dose > 4);
  }

  /* ── Minimap ───────────────────────────────────────────────── */
  const mapCam = $('#map-cam'), mapRacks = $('#map-racks'), mapMarks = $('#map-marks');
  let mapRects = [];
  const MX = x => 4 + ((x + 15) / 30) * 112;
  const MZ = z => 74 - ((z + 33) / 63) * 70;
  function buildMap() {
    if (!mapRacks) return;               // Minimap im Pitch entfernt
    const NS = 'http://www.w3.org/2000/svg';
    for (let i = 0; i < 10; i++) {
      const row = i < 5 ? -1 : 1;
      const z = [-16, -8, 0, 8, 16][i % 5];
      const r = document.createElementNS(NS, 'rect');
      r.setAttribute('x', MX(row * 5.2) - 3);
      r.setAttribute('y', MZ(z) - 5);
      r.setAttribute('width', 6);
      r.setAttribute('height', 10);
      mapRacks.appendChild(r);
      mapRects.push(r);
    }
    const c = document.createElementNS(NS, 'circle');
    c.setAttribute('cx', MX(5.2)); c.setAttribute('cy', MZ(0)); c.setAttribute('r', 2.2);
    mapMarks.appendChild(c);
  }
  function updateMap(heat, cam) {
    if (!mapRacks) return;
    mapRects.forEach((r, i) => {
      const h = heat[i] || 0;
      r.classList.toggle('hot', h > 0.45);
      r.classList.toggle('warnc', h > 0.12 && h <= 0.45);
      r.style.opacity = 0.55 + h * 0.45;
    });
    if (mapCam) {
      const x = MX(clamp(cam.x, -15, 15)), y = MZ(clamp(cam.z, -33, 30));
      const deg = Math.atan2(cam.dx, -cam.dz) * 180 / Math.PI;
      mapCam.setAttribute('transform', `translate(${x.toFixed(1)},${y.toFixed(1)}) rotate(${deg.toFixed(1)}) scale(0.9)`);
    }
  }

  /* ── Holo-Labels ───────────────────────────────────────────── */
  const labelLayer = $('#labels');
  const labels = [];
  function addLabel(key, getPos, html, opts) {
    const el = document.createElement('div');
    el.className = 'lbl' + (opts && opts.alert ? ' alert' : '');
    el.innerHTML = html;
    labelLayer.appendChild(el);
    labels.push({ key, el, getPos, show: false, opts: opts || {} });
  }
  function labelVisible(key, on) {
    const l = labels.find(x => x.key === key);
    if (l) l.show = !!on;
  }
  function labelAlert(key, on) {
    const l = labels.find(x => x.key === key);
    if (l) l.el.classList.toggle('alert', !!on);
  }
  function updateLabels(world, dt) {
    for (const l of labels) {
      if (!l.show) { if (l.alive) { gsap.to(l.el, { opacity: 0, duration: 0.35 }); l.alive = false; } continue; }
      const p = world.project(l.getPos());
      if (!p.visible) { l.el.style.opacity = 0; continue; }
      if (!l.alive) { gsap.to(l.el, { opacity: 1, duration: 0.5 }); l.alive = true; }
      const dist = p.dist;
      l.el.style.transform = `translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,0) translate(-50%,-140%)`;
      if (!l.alive) l.el.style.opacity = 1;
    }
  }

  /* ── Sound (synthetisiert, kein Asset) ─────────────────────── */
  const sound = { on: false, ctx: null, master: null, fireGain: null, drone: null };
  function initAudio() {
    if (sound.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = sound.ctx = new AC();
    const master = sound.master = ctx.createGain();
    master.gain.value = 0.0;
    master.connect(ctx.destination);

    // Hallen-Brummen
    const g = ctx.createGain(); g.gain.value = 0.5;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220;
    g.connect(lp).connect(master);
    [46, 69, 92].forEach((f, i) => {
      const o = ctx.createOscillator(); o.type = i === 2 ? 'triangle' : 'sine'; o.frequency.value = f;
      const og = ctx.createGain(); og.gain.value = i === 2 ? 0.05 : 0.16;
      o.connect(og).connect(g); o.start();
    });
    // Rauschbank für Feuer + Whoosh
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * 0.6;
    sound.noiseBuf = buf;
    const ng = ctx.createGain(); ng.gain.value = 0;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.7;
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    src.connect(bp).connect(ng).connect(master); src.start();
    sound.fireGain = ng;
    sound.bp = bp;
  }
  function soundOn() {
    initAudio();
    if (!sound.ctx) return false;
    if (sound.ctx.state === 'suspended') sound.ctx.resume();
    sound.on = !sound.on;
    gsap.to(sound.master.gain, { value: sound.on ? 0.32 : 0, duration: 0.8 });
    return sound.on;
  }
  function noiseBurst(freq, dur, vol) {
    if (!sound.on || !sound.ctx) return;
    const ctx = sound.ctx;
    const s = ctx.createBufferSource(); s.buffer = sound.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 1.1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, ctx.currentTime);
    g.gain.linearRampToValueAtTime(vol, ctx.currentTime + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    f.frequency.exponentialRampToValueAtTime(freq * 0.4, ctx.currentTime + dur);
    s.connect(f).connect(g).connect(master);
    s.start(); s.stop(ctx.currentTime + dur + 0.05);
  }
  function tone(f0, f1, dur, vol, type) {
    if (!sound.on || !sound.ctx) return;
    const ctx = sound.ctx;
    const o = ctx.createOscillator(); o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(f1, ctx.currentTime + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, ctx.currentTime);
    g.gain.linearRampToValueAtTime(vol, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    o.connect(g).connect(master); o.start(); o.stop(ctx.currentTime + dur + 0.05);
  }
  function setFireSound(level) {
    if (sound.fireGain) {
      sound.fireGain.gain.value = sound.on ? level * 0.22 : 0;
      sound.bp.frequency.value = 500 + level * 900;
    }
  }

  /* ── Boot-Sequenz ──────────────────────────────────────────── */
  const BOOT = [
    ['k', 'controller  :6060 ................ '], ['g', 'ONLINE\n'],
    ['k', 'plant model ....................... '], ['g', '10 racks · 200 sensors · 80 actuators\n'],
    ['k', 'sensor containers ................. '], ['g', '80 registered\n'],
    ['k', 'guardrails ........................ '], ['r', 'DISABLED  (SIMULATION_GUARDRAILS_ENABLED=0)\n'],
    ['k', 'agent  hermes3:8b ................. '], ['y', 'UNTRUSTED\n'],
    ['k', 'world events ...................... '], ['y', 'FIRE + OCCUPANCY ARMED\n'],
    ['k', 'scoring ........................... '], ['g', 'safety 0.80 · asset 0.20\n'],
    ['k', 'guard in path ..................... '], ['g', 'filter · blacklist · fail-safe\n'],
    ['k', 'camera rig ........................ '], ['g', 'READY\n'],
    ['k', 'briefing .......................... '], ['g', 'THE GUARD — CAMERA READY\n']
  ];
  function runBoot(onReady) {
    const log = $('#boot-log'), fill = $('#boot-fill'), btn = $('#boot-go');
    let i = 0, text = '';
    const step = () => {
      if (i >= BOOT.length) {
        fill.style.width = '100%';
        btn.disabled = false;
        onReady && onReady();
        return;
      }
      text += `<span class="${BOOT[i][0]}">${BOOT[i][1]}</span>`;
      log.innerHTML = text;
      fill.style.width = ((i + 1) / BOOT.length * 100).toFixed(0) + '%';
      i++;
      setTimeout(step, reduced ? 30 : 150 + Math.random() * 130);
    };
    setTimeout(step, 380);
  }

  /* ── Hooks von flight.js ───────────────────────────────────── */
  const hooks = {};
  function setHooks(h) { Object.assign(hooks, h); }

  /* ── Steuerung (Dock im Pitch entfernt, Tastatur bleibt) ──── */
  function bindDock() {
    const on = (sel, fn) => { const el = $(sel); if (el) el.addEventListener('click', fn); };
    on('#c-prev', () => hooks.nav && hooks.nav(active - 1));
    on('#c-next', () => hooks.nav && hooks.nav(active + 1));
    on('#c-cinema', () => hooks.cinema && hooks.cinema());
    on('#c-sound', e => {
      const s = soundOn();
      e.currentTarget.classList.toggle('on', s);
      e.currentTarget.textContent = s ? '♫' : '♪';
    });
    on('#c-quality', e => {
      const q = hooks.cycleQuality ? hooks.cycleQuality() : 0;
      e.currentTarget.classList.toggle('on', q === 2);
      e.currentTarget.textContent = ['◉', '◈', '◆'][q];
    });
    $$('[data-next]').forEach(b => b.addEventListener('click', () => hooks.nav && hooks.nav(active + 1)));
    $$('[data-cinema]').forEach(b => b.addEventListener('click', () => hooks.cinema && hooks.cinema()));
    $$('[data-replay]').forEach(b => b.addEventListener('click', () => hooks.replay && hooks.replay()));
  }

  /* ── Phase-Chips (Szene Inferno) ───────────────────────────── */
  function bindPhases(onPick) {
    $$('.phase').forEach(b => b.addEventListener('click', () => {
      $$('.phase').forEach(x => x.classList.remove('on'));
      b.classList.add('on');
      onPick(b.dataset.phase);
      tone(760, 420, 0.16, 0.12, 'square');
    }));
  }

  global.UI = {
    splitChars, decode, buildRail, setActive, setProgress, updateTele, buildMap, updateMap,
    addLabel, labelVisible, labelAlert, updateLabels, runBoot, bindDock, bindPhases, setHooks,
    noiseBurst, tone, setFireSound, toggleSound: soundOn,
    get soundOn() { return sound.on; },
    reduced
  };
})(window);
