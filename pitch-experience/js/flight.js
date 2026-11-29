/* ═══════════════════════════════════════════════════════════════
   flight.js — Kamerafahrt, Szenen-Choreografie, Input, Loop.
   ═══════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const reduced = UI.reduced;

  const canvas = $('#gl');
  if (!WORLD.init(canvas)) {
    $('#no3d').hidden = false;
    $('#boot').classList.add('done');
    return;
  }
  const W = WORLD;
  const cam = W.camera;

  /* ═══════════ Scenes (follows the speaker script) ═══════════
     Showcase, nicht Drohne: jede Szene ist EIN decisive Bahnstück,
     das ausbremst und ruhig steht. Kein Orbit, kein Bob, kein Banking. */
  const SCENES = [
    {
      title: 'Trust', fov: 48, hold: 6.5,
      wp: [[0, 2.6, 37.0], [0, 2.6, 35.6]],
      look: [[0, 3.2, 26], [0, 4.1, 15.0]],
      focus: [0, 17], fAmt: 0.42, fR: 18,
      fire: 'none', doors: 0, labels: [],
      enter() { W.setDoors(0); gsap.to(W.state, { doors: 1, duration: 2.6, delay: 1.1, ease: 'power2.inOut' }); },
      tick(l) { if (l > 4.6) W.setDoors(1); }
    },
    {
      title: 'The Guard', fov: 46, hold: 11,
      wp: [[0, 3.0, 17.0], [0.9, 3.4, 11.5]],
      look: [[0, 3.0, 8], [0, 2.7, 2.4]],
      focus: [0, 2], fAmt: 0.86, fR: 7.5,
      fire: 'none', doors: 1, conduit: 1, labels: ['agent', 'shell'],
      tick(l) {
        if (l > 3.6 && !this._p) { this._p = 1; UI.tone(300, 220, 0.35, 0.09, 'triangle'); }
      }
    },
    {
      title: 'The Stage', fov: 50, hold: 12,
      wp: [[0, 3.4, 21.0], [0.3, 3.55, 21.4]],
      look: [[1.0, 2.4, 6], [1.6, 2.55, 1.0]],
      focus: [5.2, 8], fAmt: 0.72, fR: 13,
      fire: 'none', doors: 1, labels: ['rack']
    },
    {
      title: 'Sensors 01', fov: 40, hold: 13,
      wp: [[-0.4, 3.4, 10.5], [-0.7, 2.83, 4.0]],
      look: [[-4.0, 2.4, 3.0], [-4.25, 2.02, -0.45]],
      focus: [-5.2, 0], fAmt: 0.9, fR: 6.5,
      fire: 'none', doors: 1, labels: ['rack'],
      enter() { W.setNoise(0); W.setFilter(0); },
      tick(l) {
        if (l > 1.1 && !this._n) {
          this._n = 1;
          gsap.to(W.state, { noise: 1, duration: 2.6, ease: 'power1.inOut' });
          UI.tone(160, 150, 0.6, 0.05, 'sine');
        }
        if (l > 4.6 && !this._f) {
          this._f = 1;
          gsap.to(W.state, { filter: 1, duration: 3.0, ease: 'power2.inOut' });
          UI.tone(520, 700, 0.5, 0.07, 'sine');
        }
        const n = W.state.noise, f = W.state.filter;
        const raw = 2.4 + n * (1.5 + 0.9 * Math.sin(l * 6.1));
        const est = Math.max(0.28, 2.4 - f * 2.05);
        meter('#m-raw', '#m-raw-v', raw, '°C');
        meter('#m-est', '#m-est-v', est, '°C');
      }
    },
    {
      title: 'Missing 01b', fov: 40, hold: 13,
      wp: [[2.0, 3.3, 0.6], [0.65, 2.74, 4.4]],
      look: [[4.6, 2.2, 5.6], [4.25, 2.08, 7.6]],
      focus: [5.2, 8], fAmt: 0.9, fR: 6.5,
      fire: 'none', doors: 1, labels: ['rack', 'derive'],
      enter() { W.setDropout(0); W.setDerived(0); this._pick = -99; },
      tick(l) {
        if (l > 1.0 && !this._d) {
          this._d = 1;
          gsap.to(W.state, { dead: 0.62, duration: 2.2, ease: 'power1.inOut' });
          UI.noiseBurst(900, 0.5, 0.12);
        }
        if (l > 4.0 && !this._r) {
          this._r = 1;
          gsap.to(W.state, { derive: 1, dead: 0.24, duration: 2.4, ease: 'power2.inOut' });
          UI.tone(660, 880, 0.5, 0.08, 'sine');
        }
      },
      exit() { W.setDropout(0); W.setDerived(0); }
    },
    {
      title: 'Blacklist 02', fov: 46, hold: 12,
      wp: [[1.6, 3.0, 14.0], [0.6, 3.2, 9.6]],
      look: [[0.4, 2.9, 6.0], [0, 2.7, 2.6]],
      focus: [0, 2], fAmt: 0.82, fR: 7,
      fire: 'none', doors: 1, conduit: 1, labels: ['agent', 'shell', 'blocked'],
      enter() { W.setBlockAll(true); this._next = 1.8; },
      tick(l) {
        if (l > this._next) {
          this._next = l + 4.4;
          W.actuatorPulse(6, true);
          UI.tone(200, 140, 0.3, 0.1, 'sawtooth');
          gsap.delayedCall(0.55, () => { W.pulseBlock(); UI.noiseBurst(500, 0.35, 0.14); });
          gsap.delayedCall(1.5, () => W.actuatorPulse(6, false));
        }
      },
      exit() { W.setBlockAll(false); W.actuatorPulse(6, false); }
    },
    {
      title: 'Fail-safe 03', fov: 47, hold: 16,
      wp: [[0.6, 3.3, -3.2], [-0.1, 2.95, -3.0]],
      look: [[5.0, 2.3, -5.4], [4.05, 2.62, -7.72]],
      focus: [5.2, -8], fAmt: 0.95, fR: 6,
      fire: 'none', doors: 1, labels: ['rack'],
      phases: [[1.0, 'ignition'], [4.8, 'smouldering'], [8.4, 'flaming']],
      enter() { this._pick = -99; this._g = 0; this._m = 0; markPhase('none'); },
      tick(l) {
        if (l - this._pick > 3.4) {
          let c = null;
          for (const [t, p] of this.phases) if (l >= t) c = p;
          if (c && c !== this._last) { this._last = c; W.setFire(c); markPhase(c); }
        }
        // Guard-Regel greift, ohne das Modell zu fragen
        if (l > 2.6 && !this._g) {
          this._g = 1;
          W.setEvac(true); W.setGroup('people', 1);
          UI.tone(880, 660, 0.6, 0.12, 'square');
          lat('#lat-guard', '#lat-guard-v', 0.10, 0.3);
        }
        if (l > 6.4 && !this._m) {
          this._m = 1;
          UI.tone(240, 180, 0.4, 0.08, 'sawtooth');
          lat('#lat-model', '#lat-model-v', 1.0, 4.2);
        }
      },
      exit() { W.setEvac(false); }
    },
    {
      title: 'Three things', fov: 48, hold: 10.5,
      wp: [[-1.2, 4.4, 21.0], [-1.8, 4.2, 15.5]],
      look: [[0, 3.0, 10], [0, 2.7, 5.0]],
      focus: [0, 6], fAmt: 0.6, fR: 13,
      fire: 'smouldering', doors: 1, conduit: 1, chain: 1, labels: ['agent', 'shell']
    },
    {
      title: 'Thank you', fov: 50, hold: 12,
      wp: [[0, 4.4, 15], [0, 3.2, 23.0]],
      look: [[0, 2.4, 4], [0, 2.6, 7.0]],
      focus: [0, 4], fAmt: 0.35, fR: 20,
      fire: 'suppressed', doors: 1, chain: 0, labels: [],
      enter() {
        W.setFire('suppressed');
        gsap.delayedCall(2.2, () => W.setFire('none'));
      }
    }
  ];

  function meter(barSel, valSel, v, unit) {
    const bar = $(barSel), val = $(valSel);
    if (!bar || !val) return;
    bar.style.setProperty('--w', clamp(v / 6, 0.04, 1) * 100 + '%');
    val.textContent = '±' + v.toFixed(1) + ' ' + unit;
  }
  function lat(barSel, valSel, frac, seconds) {
    const bar = $(barSel), val = $(valSel);
    if (!bar || !val) return;
    bar.style.setProperty('--w', clamp(frac, 0.04, 1) * 100 + '%');
    val.textContent = seconds.toFixed(1) + ' s';
  }
  function markPhase(p) {
    $$('.phase').forEach(x => x.classList.toggle('on', x.dataset.phase === p));
  }

  /* ═══════════ DOM-Choreografie ═══════════ */
  const sections = $$('.scene');
  sections.forEach(s => {
    const t = $('[data-split]', s);
    if (t) UI.splitChars(t);
  });

  function sideOf(el) {
    if (el.classList.contains('panel-e') || el.classList.contains('panel-se') ||
        el.classList.contains('duo') || el.classList.contains('tri') || el.classList.contains('hours')) return -1;
    return 1;
  }

  function buildIn(el) {
    const tl = gsap.timeline({ defaults: { overwrite: true } });
    const head = $('.ch-head', el);
    if (head) tl.fromTo(head, { opacity: 0 }, { opacity: 1, duration: 0.5 }, 0);

    // Titel: kurz und sauber — auf Distanz muss jeder Buchstabe sofort stehen
    const title = $('[data-split]', el);
    if (title) {
      // buildOut hat den Elternknoten auf 0 gefahren — hier zurück auf 1,
      // sonst bleibt der Titel beim zweiten Betreten der Folie unsichtbar.
      gsap.set(title, { opacity: 1, y: 0 });
      const chars = UI.splitChars(title);
      gsap.set(chars, { opacity: 0, y: reduced ? 0 : 18 });
      tl.to(chars, {
        opacity: 1, y: 0, duration: reduced ? 0.2 : 0.42, ease: 'power2.out',
        stagger: { amount: reduced ? 0 : 0.16, from: 'start' }
      }, 0.04);
    }

    const rises = $$('[data-rise]', el);
    gsap.set(rises, { opacity: 0, y: reduced ? 0 : 14 });
    tl.to(rises, {
      opacity: 1, y: 0, duration: reduced ? 0.2 : 0.45, ease: 'power2.out',
      stagger: { amount: 0.14, each: 0.05 }
    }, 0.12);

    const panels = $$('[data-panel]', el);
    gsap.set(panels, { opacity: 0, y: reduced ? 0 : 16 });
    let acc = 0.14;
    panels.forEach((p, i) => {
      acc += Math.max(0.05, 0.12 - i * 0.02);
      tl.to(p, { opacity: 1, y: 0, duration: reduced ? 0.2 : 0.45, ease: 'power2.out' }, acc);
    });

    $$('[data-decode]', el).forEach(d => tl.fromTo(d, { opacity: 0 }, { opacity: 1, duration: 0.45 }, 0.22));
    return tl;
  }

  function buildOut(el, dir) {
    const tl = gsap.timeline({ defaults: { overwrite: true } });
    const all = ['[data-split]', '[data-panel]', '[data-rise]', '.ch-head']
      .flatMap(s => $$(s, el));
    tl.to(all, {
      opacity: 0, y: reduced ? 0 : (dir > 0 ? -8 : 8),
      duration: reduced ? 0.12 : 0.24, ease: 'power1.in'
    }, 0);
    const chars = (el.querySelector('[data-split]') || {})._chars;
    if (chars) tl.to(chars, { opacity: 0, duration: 0.2 }, 0);
    return tl;
  }

  /* ═══════════ Slideshow-Kamera ═══════════
     Jede Szene = EINE feste Einstellung (cam + look). Der Wechsel ist eine
     langsame, gleichmäßige Fahrt unter einer weichen Blende — kein Schwung,
     kein Ruckeln, keine Drift, kein Banking. */
  let cur = -1, busy = false, lastGo = 0;
  const MOVE = 1.35;                                  // Sekunden pro Shot-Wechsel
  const shot = { px: 0, py: 2.0, pz: 35.5, lx: 0, ly: 3.4, lz: 26, push: 0 };
  const lookV = new THREE.Vector3(0, 3, 10);
  const par = { x: 0, y: 0, tx: 0, ty: 0 };
  const drag = { yaw: 0, pitch: 0, tyaw: 0, tpitch: 0, down: false, px: 0, py: 0 };
  let fovNow = 50;
  let sceneT = 0;
  let cinema = false, cinemaTO = null;
  const veil = document.getElementById('veil');

  function dissolve(hold) {
    if (!veil || reduced) return;
    gsap.killTweensOf(veil);
    gsap.timeline()
      .to(veil, { opacity: 1, duration: 0.28, ease: 'power1.out' })
      .to(veil, { opacity: 0, duration: 0.72, ease: 'power1.inOut', delay: Math.max(0.05, hold - 0.28) });
  }
  function goTo(i, opts) {
    i = clamp(i, 0, SCENES.length - 1);
    if (i === cur) return;
    const now = performance.now();
    if (now - lastGo < 420) return;   // Slideshow: pro Geste genau ein Slide, kein Durchreichen
    lastGo = now;
    const dir = i > cur ? 1 : -1;
    const s = SCENES[i];
    const prev = cur >= 0 ? sections[cur] : null;

    if (prev) buildOut(prev, dir);
    cur = i;
    sceneT = 0;
    sections.forEach((el, k) => {
      el.classList.toggle('active', k === i);
      el.style.pointerEvents = k === i ? 'auto' : 'none';
    });
    const tl = buildIn(sections[i]);
    s._tl = tl;

    // Weltzustand
    const g = { conduit: 0, people: 0, chain: 0, lattice: 0 };
    ['conduit', 'people', 'chain', 'lattice'].forEach(k => { if (s[k]) g[k] = 1; });
    ['conduit', 'people', 'chain', 'lattice'].forEach(k => W.setGroup(k, !!g[k]));
    if (s.fire !== undefined) { W.setFire(s.fire); markPhase(s.fire); }
    if (s.doors !== undefined && i !== 0) W.setDoors(s.doors);

    // Guard-Feature-Zustände: jede Szene baut sie selbst auf
    gsap.killTweensOf(W.state, 'noise,filter,dead,derive');
    W.setNoise(0); W.setFilter(0); W.setDropout(0); W.setDerived(0); W.setBlockAll(false);

    s.enter && s.enter();

    // Labels pro Szene
    W.anchors && applyLabels(i);

    // Shot-Wechsel: Blende zu, die Fahrt liegt komplett unter der Blende, dann Blende auf
    busy = true;
    const wp = s.wp[s.wp.length - 1], lk = s.look[s.look.length - 1];
    const d = Math.hypot(wp[0] - shot.px, wp[1] - shot.py, wp[2] - shot.pz);
    const mv = reduced ? 0.4 : clamp(1.1 + d * 0.045, 1.1, 1.9);
    dissolve(Math.min(mv, 1.4));
    gsap.killTweensOf(shot);
    gsap.to(shot, {
      px: wp[0], py: wp[1], pz: wp[2], lx: lk[0], ly: lk[1], lz: lk[2],
      duration: mv, ease: 'power2.inOut',
      onComplete() {
        busy = false;
        s.fovPunch && s.fovPunch();
        if (cinema) scheduleCinema();
      }
    });
    gsap.to({ v: fovNow }, {
      v: s.fov, duration: mv, ease: 'power2.inOut',
      onUpdate() { setFov(this.targets()[0].v); }
    });
    // hauchdünner, gleichmäßiger Push-in, während die Szene steht — kein Wackeln
    shot.push = 0;
    if (!reduced) gsap.to(shot, { push: s.push === 0 ? 0 : 0.5, duration: 10, ease: 'none', delay: mv });

    // Regie: der Fokus wandert zum neuen Abschnitt, der Rest der Halle tritt zurück
    gsap.killTweensOf(W.state, 'focusX,focusZ,focusAmt,focusR');
    const f = s.focus || [0, 0];
    gsap.to(W.state, {
      focusX: f[0], focusZ: f[1],
      focusAmt: s.fAmt === undefined ? 0.8 : s.fAmt,
      focusR: s.fR || 9,
      duration: mv * 1.15, ease: 'power2.inOut', delay: reduced ? 0 : 0.2
    });
    UI.noiseBurst(700, 0.5, 0.1);
    UI.setActive(i, SCENES.length);
    if (cinema) { clearTimeout(cinemaTO); }
  }

  function applyLabels(i) {
    const want = SCENES[i].labels || [];
    ['agent', 'shell', 'ctrl', 'mon', 'rack', 'derive', 'blocked'].forEach(k =>
      UI.labelVisible(k, want.indexOf(k) >= 0));
  }

  function setFov(v) {
    fovNow = v;
    cam.fov = v;
    cam.updateProjectionMatrix();
  }

  function nextCinema() {
    if (cur >= SCENES.length - 1) { cinema = false; return; }
    goTo(cur + 1);
  }
  function scheduleCinema() {
    clearTimeout(cinemaTO);
    cinemaTO = setTimeout(nextCinema, ((SCENES[cur] || SCENES[0]).hold || 8) * 1000);
  }
  function toggleCinema() {
    cinema = !cinema;
    if (cinema) scheduleCinema(); else clearTimeout(cinemaTO);
  }
  function cycleQuality() {
    const q = (W.quality + 1) % 3;
    W.setQuality(q);
    return q;
  }

  /* ═══════════ Input ═══════════ */
  UI.setHooks({
    nav: i => goTo(i),
    cinema: toggleCinema,
    replay: () => { goTo(0); },
    cycleQuality
  });
  UI.bindDock();
  UI.bindPhases(p => {
    const s = SCENES[cur] || SCENES[0];
    s._pick = sceneT;
    W.setFire(p);
    markPhase(p);
    if (p === 'flashover') { W.shake(1.2); domFlash(); }
  });

  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    if (k === 'ArrowRight' || k === 'PageDown' || k === 'j') { e.preventDefault(); goTo(cur + 1); }
    else if (k === 'ArrowLeft' || k === 'PageUp' || k === 'k') { e.preventDefault(); goTo(cur - 1); }
    else if (k === ' ' || k === 'p' || k === 'P') { e.preventDefault(); toggleCinema(); }
    else if (k === 'm' || k === 'M') { UI.toggleSound(); }
    else if (k === 'q' || k === 'Q') { cycleQuality(); }
    else if (k >= '1' && k <= '9') { goTo(parseInt(k, 10) - 1); }
    else if (k === 'Home') { goTo(0); }
    else if (k === 'End') { goTo(SCENES.length - 1); }
  });

  let wheelAcc = 0, wheelLock = 0;
  addEventListener('wheel', e => {
    if (performance.now() < wheelLock) return;
    wheelAcc += e.deltaY;
    if (Math.abs(wheelAcc) > 110) {
      goTo(cur + (wheelAcc > 0 ? 1 : -1));
      wheelAcc = 0;
      wheelLock = performance.now() + 900;
    }
  }, { passive: true });

  addEventListener('pointerdown', e => {
    if (e.target.closest('button, a, .panel, .dec, .arch, .slab, .hour, .phase, #dock, #rail')) return;
    drag.down = true; drag.px = e.clientX; drag.py = e.clientY;
    document.body.style.cursor = 'grabbing';
  });
  addEventListener('pointermove', e => {
    if (drag.down) {
      drag.tyaw = clamp(drag.tyaw + (e.clientX - drag.px) * 0.0022, -0.5, 0.5);
      drag.tpitch = clamp(drag.tpitch + (e.clientY - drag.py) * 0.0016, -0.28, 0.28);
      drag.px = e.clientX; drag.py = e.clientY;
    } else {
      par.tx = (e.clientX / innerWidth - 0.5) * 2;
      par.ty = (e.clientY / innerHeight - 0.5) * 2;
    }
  });
  addEventListener('pointerup', () => { drag.down = false; document.body.style.cursor = ''; });
  addEventListener('pointercancel', () => { drag.down = false; document.body.style.cursor = ''; });

  let touchY = null;
  addEventListener('touchstart', e => { touchY = e.touches[0].clientY; }, { passive: true });
  addEventListener('touchend', e => {
    if (touchY === null) return;
    const dy = touchY - e.changedTouches[0].clientY;
    if (Math.abs(dy) > 60) goTo(cur + (dy > 0 ? 1 : -1));
    touchY = null;
  }, { passive: true });

  function domFlash() {
    gsap.killTweensOf('#flash');
    gsap.fromTo('#flash', { opacity: 0 }, { opacity: 0.9, duration: 0.09, yoyo: true, repeat: 1 });
  }

  addEventListener('resize', () => W.resize());

  /* ═══════════ Labels ═══════════ */
  function setupLabels() {
    const A = W.anchors;
    UI.addLabel('agent', () => A.agent.clone().setY(A.agent.y + 1.3),
      '<b>AGENT</b> hermes3:8b · Ollama · CPU');
    UI.addLabel('shell', () => A.shell.clone().setY(A.shell.y + 2.6),
      '<b>THE GUARD</b> proxy · blacklist · fail-safe');
    UI.addLabel('ctrl', () => A.ctrl.clone().setY(A.ctrl.y + 3.4),
      '<b>CONTROLLER</b> :6060 · plant state');
    UI.addLabel('rack', () => W.rackWorld(6).setY(4.5), 'RACK 7 · <b>fire_state</b>');
    UI.addLabel('derive', () => W.sensorWorld(6, 1, 6).lerp(W.sensorWorld(6, 0, 2), 0.5)
      .add(new THREE.Vector3(-0.9, 0.3, 0)), '<b>DERIVED</b> o2 ← co2');
    UI.addLabel('blocked', () => A.shell.clone().setY(A.shell.y + 1.7),
      '<b>COMMAND BLOCKED</b> all sensors nominal');
  }

  /* ═══════════ Loop ═══════════ */
  const upV = new THREE.Vector3(0, 1, 0);
  const dirV = new THREE.Vector3();
  const rightV = new THREE.Vector3();
  const tmpP = new THREE.Vector3();
  const tmpL = new THREE.Vector3();
  let last = performance.now(), fpsAcc = 0, fpsN = 0, autoQ = false;

  function frame(now) {
    requestAnimationFrame(frame);
    const raw = (now - last) / 1000;
    const dt = Math.min(0.12, raw);
    last = now;
    const t = now / 1000;
    sceneT += dt;

    const s = SCENES[cur] || SCENES[0];
    s.tick && s.tick(sceneT);

    // Welt fortschreiben
    W.tick(dt, t);

    // Parallax & Drag weich
    par.x += (par.tx - par.x) * Math.min(1, dt * 2.2);
    par.y += (par.ty - par.y) * Math.min(1, dt * 2.2);
    drag.yaw += (drag.tyaw - drag.yaw) * Math.min(1, dt * 4);
    drag.pitch += (drag.tpitch - drag.pitch) * Math.min(1, dt * 4);
    if (!drag.down) { drag.tyaw *= 1 - Math.min(1, dt * 0.9); drag.tpitch *= 1 - Math.min(1, dt * 0.9); }

    // Shot-Position (feste Einstellung pro Szene, gleichmäßige Fahrt dazwischen)
    tmpP.set(shot.px, shot.py, shot.pz);
    tmpL.set(shot.lx, shot.ly, shot.lz);

    if (!reduced) {
      if (shot.push) {
        dirV.subVectors(tmpL, tmpP).normalize().multiplyScalar(shot.push);
        tmpP.add(dirV);
      }
      // minimale Parallax — die Halle bleibt, der Bildrand wackelt nicht
      tmpP.x += par.x * 0.05;
      tmpP.y += -par.y * 0.03;

      // Shake nur für harte Momente (Flashover)
      const sh = W.state.shakeAmt;
      if (sh > 0.001) {
        const a = sh * sh * 0.22;
        tmpP.x += (Math.random() - 0.5) * a;
        tmpP.y += (Math.random() - 0.5) * a;
        tmpP.z += (Math.random() - 0.5) * a * 0.4;
        tmpL.x += (Math.random() - 0.5) * a * 0.6;
        tmpL.y += (Math.random() - 0.5) * a * 0.6;
      }
    }

    dirV.subVectors(tmpL, tmpP).normalize();
    cam.position.copy(tmpP);
    lookV.copy(tmpL);
    cam.lookAt(lookV);

    // Blick-Rotation per Drag
    if (Math.abs(drag.yaw) > 0.0005 || Math.abs(drag.pitch) > 0.0005) {
      cam.rotateY(-drag.yaw);
      cam.rotateX(-drag.pitch);
    }

    // Telemetrie aus Physik-Level ableiten
    const fl = W.state.fireLevel;
    const tele = W.telemetry;
    UI.setFireSound(fl);

    // Heat-Overlay
    const heat = $('#heat');
    heat.style.opacity = (fl * 0.85).toFixed(3);

    // Blickrichtung (für Drag-Yaw & Parallax)
    cam.getWorldDirection(dirV);
    rightV.crossVectors(dirV, upV).normalize();

    UI.updateLabels(W, dt);
    UI.setProgress(clamp((cur + Math.min(1, sceneT / (s.hold || 8))) / SCENES.length, 0, 1));

    // Auto-Qualität: fährt stufenweise herunter, wenn es zu langsam ist
    fpsAcc += raw; fpsN++;
    if (fpsAcc > 2.2) {
      const fps = fpsN / fpsAcc;
      if (fps < 30 && W.quality > 0 && sceneT > 1.5) W.setQuality(W.quality - 1);
      fpsAcc = 0; fpsN = 0;
    }

    W.render();
  }

  /* ═══════════ Start ═══════════ */
  function boot() {
    gsap.ticker.lagSmoothing(0);   // Choreografie läuft in Realzeit, auch bei Framerate-Einbrüchen
    UI.buildRail(SCENES);
    W.setQuality(2);
    setupLabels();
    setFov(SCENES[0].fov);
    requestAnimationFrame(frame);
    UI.runBoot(() => {
      const btn = $('#boot-go');
      btn.addEventListener('click', () => {
        $('#boot').classList.add('done');
        setTimeout(() => $('#boot').remove(), 1000);
        goTo(0);
      });
    });
  }
  boot();
})(window);
