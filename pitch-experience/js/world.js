/* ═══════════════════════════════════════════════════════════════
   world.js — die Halle. Three.js r128.
   Aufbau: 10 Racks, 200 Sensorpunkte, 80 Aktuatoren, Gang mit
   Evakuierungsstreifen, Deckenraster, Glastrennwand mit Schiebetüren,
   Agent-Knoten, Proxy-Hülle, Datenleitung, Personen, Merkle-Kette,
   Rauch/Funken/Flammen-Schicht, Bloom + FXAA.
   ═══════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  const TAU = Math.PI * 2;
  const RACKS = [];
  const RACK_POS = [];
  // Reihe A (x<0): Racks 1..5, Reihe B (x>0): Racks 6..10.
  const ZS = [-16, -8, 0, 8, 16];
  const ROW_X = 5.2;
  for (let i = 0; i < 10; i++) {
    const row = i < 5 ? -1 : 1;
    const z = ZS[i % 5];
    RACK_POS.push(new THREE.Vector3(row * ROW_X, 0, z));
  }
  const FIRE_RACK = 6;           // Rack 7 (index 6)  → x=+5.2, z=-8
  const FIRE_AT = RACK_POS[FIRE_RACK];

  let renderer, scene, camera, composer, bloomPass, fxaaPass, gammaPass, edgePass;
  let usePost = true, quality = 2;
  let clock = 0;

  /* ── Gruppen, pro Szene ein-/ausgeblendet ─────────────────── */
  const G = {};

  /* ── Material/Texture-Helfer ──────────────────────────────── */
  function gridTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const x = c.getContext('2d');
    x.fillStyle = '#05090c';
    x.fillRect(0, 0, 512, 512);
    x.strokeStyle = 'rgba(0,210,176,0.09)';
    x.lineWidth = 1;
    for (let i = 0; i <= 8; i++) {
      const p = (i / 8) * 512;
      x.beginPath(); x.moveTo(p, 0); x.lineTo(p, 512); x.stroke();
      x.beginPath(); x.moveTo(0, p); x.lineTo(512, p); x.stroke();
    }
    x.strokeStyle = 'rgba(0,210,176,0.028)';
    for (let i = 0; i <= 32; i++) {
      const p = (i / 32) * 512;
      x.beginPath(); x.moveTo(p, 0); x.lineTo(p, 512); x.stroke();
      x.beginPath(); x.moveTo(0, p); x.lineTo(512, p); x.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(6, 10);
    return t;
  }

  function softSprite(dark) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    if (dark) {
      g.addColorStop(0, 'rgba(190,196,200,0.85)');
      g.addColorStop(0.45, 'rgba(120,128,134,0.35)');
      g.addColorStop(1, 'rgba(90,96,102,0)');
    } else {
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.3, 'rgba(255,214,160,0.75)');
      g.addColorStop(1, 'rgba(255,120,40,0)');
    }
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  /* ═══════════════════════════════════════════════════════════ */
  function init(canvas) {
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    } catch (e) { return false; }
    if (!renderer || !renderer.getContext()) return false;

    renderer.setSize(innerWidth, innerHeight);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.8));
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.setClearColor(0x04070a, 1);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x050a0d, 0.0165);
    camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.05, 400);
    camera.position.set(0, 1.7, 40);

    buildLights();
    buildShell();
    buildRacks();
    buildSensorCloud();
    buildDerive();
    buildDust();
    buildFireFx();
    buildConduit();
    buildPeople();
    buildChain();
    buildLattice();
    buildEnvironment();
    if (global.DETAIL) { try { global.DETAIL.build(api); } catch (e) { /* Detailstufe optional */ } }
    setupPost();
    return true;
  }

  /* ── Licht ────────────────────────────────────────────────── */
  let fireLight, alarmLight, stripLights = [];
  const tmpCol = new THREE.Color();
  let lastBladeDim = 0;
  let hemiLight, keyLight, fillLight, focusSpot, focusTarget;
  function buildLights() {
    hemiLight = new THREE.HemisphereLight(0x0d3236, 0x02060a, 0.85);
    scene.add(hemiLight);
    keyLight = new THREE.DirectionalLight(0x8ff3e4, 0.85);
    keyLight.position.set(6, 18, 14);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 60;
    keyLight.shadow.camera.left = -22;
    keyLight.shadow.camera.right = 22;
    keyLight.shadow.camera.top = 22;
    keyLight.shadow.camera.bottom = -22;
    keyLight.shadow.bias = -0.0012;
    keyLight.shadow.radius = 2;
    scene.add(keyLight);
    fillLight = new THREE.DirectionalLight(0x00d2b0, 0.45);
    fillLight.position.set(-10, 8, -18);
    scene.add(fillLight);

    fireLight = new THREE.PointLight(0xff5a1e, 0, 24, 2.1);
    fireLight.position.set(FIRE_AT.x - 1.4, 2.0, FIRE_AT.z);
    scene.add(fireLight);

    alarmLight = new THREE.PointLight(0xffb020, 0, 26, 2);
    alarmLight.position.set(0, 4.4, 2);
    scene.add(alarmLight);

    for (const z of [-16, -4, 8, 20]) {
      const p = new THREE.PointLight(0x00d2b0, 0.35, 22, 2);
      p.position.set(0, 5.4, z);
      scene.add(p);
      stripLights.push(p);
    }

    // Regie-Licht: eine weiche Lampe, die dem fokussierten Abschnitt folgt
    focusTarget = new THREE.Object3D();
    scene.add(focusTarget);
    focusSpot = new THREE.SpotLight(0xcfeee4, 0, 22, 0.6, 0.95, 1.2);
    focusSpot.position.set(0, 7.3, 0);
    focusSpot.target = focusTarget;
    scene.add(focusSpot);
  }

  /* ── Environment: kleine prozedurale Reflexionskarte (PMREM) ──
     Gibt Metall, Glas und lackierten Blechen echte Highlights, ohne
     dass eine Datei geladen werden muss. */
  function buildEnvironment() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 128;
    const x = c.getContext('2d');
    const sky = x.createLinearGradient(0, 0, 0, 128);
    sky.addColorStop(0, '#081a1f');
    sky.addColorStop(0.42, '#051014');
    sky.addColorStop(0.55, '#03080a');
    sky.addColorStop(1, '#010405');
    x.fillStyle = sky; x.fillRect(0, 0, 256, 128);
    // Lichtbandleisten der Halle als helle Streifen
    x.fillStyle = 'rgba(120,230,210,.30)';
    for (let i = 0; i < 7; i++) x.fillRect(i * 37, 12, 22, 5);
    x.fillStyle = 'rgba(150,240,225,.10)';
    for (let i = 0; i < 7; i++) x.fillRect(i * 37 - 4, 8, 30, 13);
    // ein warmer Glut-Akzent (Feuerseite)
    const warm = x.createRadialGradient(196, 92, 2, 196, 92, 48);
    warm.addColorStop(0, 'rgba(255,140,60,.40)');
    warm.addColorStop(1, 'rgba(255,120,40,0)');
    x.fillStyle = warm; x.fillRect(120, 40, 136, 88);

    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.encoding = THREE.sRGBEncoding;
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
      const env = pmrem.fromEquirectangular(tex).texture;
      scene.environment = env;
      pmrem.dispose();
    } catch (e) { /* PMREM nicht verfügbar — bleibt ohne Reflexion */ }
    tex.dispose();

    // Reflexionsstärke pro Materialart justieren
    scene.traverse(o => {
      const m = o.material;
      if (!m || m.isShaderMaterial || !('envMapIntensity' in m)) return;
      m.envMapIntensity = o === floorMesh ? 0.12 : (m.metalness > 0.5 ? 0.34 : 0.18);
    });
  }

  /* ── Hülle: Boden, Wände, Decke, Glastrennwand + Türen ────── */
  let doorL, doorR, evacStrips = [], ceilBars = [];
  let floorMesh;
  function buildShell() {
    const floorMat = new THREE.MeshStandardMaterial({
      map: gridTexture(), color: 0x0a1216, roughness: 0.72, metalness: 0.35
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(34, 62), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.z = -2;
    floor.receiveShadow = true;
    floorMesh = floor;
    scene.add(floor);

    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x070d11, roughness: 0.9, metalness: 0.1, side: THREE.DoubleSide
    });
    for (const sx of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(62, 8), wallMat);
      w.rotation.y = sx * -Math.PI / 2;
      w.position.set(sx * 14, 4, -2);
      scene.add(w);
    }
    const back = new THREE.Mesh(new THREE.PlaneGeometry(30, 8), wallMat);
    back.position.set(0, 4, -33);
    scene.add(back);

    // Stirnwand mit Hallenmund (Türöffnung 13,2 breit)
    const frontMat = new THREE.MeshStandardMaterial({
      color: 0x0a1418, roughness: 0.8, metalness: 0.25, side: THREE.DoubleSide
    });
    for (const sx of [-1, 1]) {
      const seg = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 8), frontMat);
      seg.position.set(sx * 10.2, 4, 26);
      scene.add(seg);
    }
    const header = new THREE.Mesh(new THREE.BoxGeometry(13.2, 0.8, 0.5), frontMat);
    header.position.set(0, 7.6, 26);
    scene.add(header);
    const mouth = new THREE.Mesh(new THREE.PlaneGeometry(13.2, 0.06),
      new THREE.MeshBasicMaterial({ color: 0x00d2b0, side: THREE.DoubleSide }));
    mouth.position.set(0, 0.03, 26);
    scene.add(mouth);

    // Decke + Lichtleisten
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(30, 62),
      new THREE.MeshStandardMaterial({ color: 0x060b0e, roughness: 1 }));
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(0, 8, -2);
    scene.add(ceil);
    const barMat = new THREE.MeshBasicMaterial({ color: 0x0a6157, fog: true });
    const barHousingMat = new THREE.MeshStandardMaterial({ color: 0x1a252b, roughness: 0.5, metalness: 0.7 });
    for (let z = -28; z <= 24; z += 4) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(9, 0.05, 0.16), barMat.clone());
      bar.position.set(0, 7.85, z);
      scene.add(bar);
      ceilBars.push(bar);
      // Gehäuse der Leuchte — gibt der Decke Struktur statt flacher Streifen
      const hous = new THREE.Mesh(new THREE.BoxGeometry(9.3, 0.16, 0.42), barHousingMat);
      hous.position.set(0, 7.93, z);
      scene.add(hous);
    }

    // Evakuierungsstreifen im Gang
    const stripMat = new THREE.MeshBasicMaterial({ color: 0x0a3330, transparent: true, opacity: 0.85 });
    for (const sx of [-1, 1]) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.02, 52), stripMat.clone());
      s.position.set(sx * 3.1, 0.02, -2);
      scene.add(s);
      evacStrips.push(s);
    }

    // Glastrennwand + Schiebetüren an der Hallenmündung
    G.doors = new THREE.Group();
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x0d3b3d, transparent: true, opacity: 0.16, roughness: 0.1, metalness: 0.4, side: THREE.DoubleSide
    });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x0e2b2c, roughness: 0.5, metalness: 0.7 });
    for (const sx of [-1, 1]) {
      const d = new THREE.Group();
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 7.2), glassMat);
      pane.position.set(sx * 3.2, 3.6, 0);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.14, 7.2, 0.14), frameMat);
      edge.position.set(sx * 6.4, 3.6, 0);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.12, 0.2), frameMat);
      sill.position.set(sx * 3.2, 7.2, 0);
      d.add(pane, edge, sill);
      G.doors.add(d);
      if (sx < 0) doorL = d; else doorR = d;
    }
    G.doors.position.z = 26;
    scene.add(G.doors);
  }

  /* ── Racks, Blades, Aktuatoren ────────────────────────────── */
  let blades, bladeColors, actuators, actColors;
  const rackMats = [];
  const ledMats = [];
  const rackBase = new THREE.Color(0x0c161b);
  const ledBase = new THREE.Color(0x17a68d);
  function buildRacks() {
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x101c22, roughness: 0.55, metalness: 0.6 });
    const postGeo = new THREE.BoxGeometry(0.1, 4, 0.1);
    const panelGeo = new THREE.BoxGeometry(0.06, 4, 1.5);
    const capGeo = new THREE.BoxGeometry(2.1, 0.14, 1.6);
    const podGeo = new THREE.BoxGeometry(0.24, 0.11, 0.24);
    const podMat = new THREE.MeshBasicMaterial({ color: 0x0f8f7c });
    const ledMat = new THREE.MeshBasicMaterial({ color: 0x17a68d });

    for (let i = 0; i < 10; i++) {
      const p = RACK_POS[i];
      const g = new THREE.Group();
      g.position.copy(p);

      const shellMat = new THREE.MeshStandardMaterial({
        color: 0x0c161b, roughness: 0.5, metalness: 0.65,
        emissive: new THREE.Color(0x000000), emissiveIntensity: 1
      });
      rackMats.push(shellMat);
      const faceX = p.x < 0 ? 1 : -1;              // shows zur Gangseite
      // Rückseite massiv, Gangseite als Öffnung mit Rahmen und Bodensotz:
      // man sieht die Geräte-Einsübe und was darin passiert.
      const backPanel = new THREE.Mesh(panelGeo, shellMat);
      backPanel.position.set(-faceX * 1.0, 2, 0);
      g.add(backPanel);
      for (const sz of [-1, 1]) {
        const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.07, 3.9, 0.1), frameMat);
        jamb.position.set(faceX * 1.0, 2, sz * 0.75);
        g.add(jamb);
      }
      const sills = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 1.5), shellMat);
      sills.position.set(faceX * 1.0, 0.2, 0);
      g.add(sills);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(postGeo, frameMat);
        post.position.set(sx * 1.02, 2, sz * 0.78);
        g.add(post);
      }
      for (const y of [0.06, 3.98]) {
        const cap = new THREE.Mesh(capGeo, shellMat);
        cap.position.set(0, y, 0);
        g.add(cap);
      }
      // Frontscheibe (Gangseite) — kaum sichtbar, nur als Glasrand
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 3.8),
        new THREE.MeshStandardMaterial({
          color: 0x04141a, transparent: true, opacity: 0.07, roughness: 0.06, metalness: 0.18,
          side: THREE.DoubleSide
        }));
      glass.rotation.y = faceX > 0 ? Math.PI / 2 : -Math.PI / 2;
      glass.position.set(faceX * 1.03, 2, 0);
      g.add(glass);

      // LED-Leisten an der Gangseite — machen die Racks lesbar
      const lm = ledMat.clone();
      ledMats.push(lm);
      for (const sz of [-0.82, 0.82]) {
        const led = new THREE.Mesh(new THREE.BoxGeometry(0.05, 3.5, 0.07), lm);
        led.position.set(faceX * 1.07, 2.0, sz);
        g.add(led);
      }

      // Sensor-Pods top/bottom
      for (const y of [3.7, 0.32]) {
        const pod = new THREE.Mesh(podGeo, podMat.clone());
        pod.position.set(faceX * 0.9, y, 0.55);
        g.add(pod);
        pod.userData.pod = true;
        const pod2 = new THREE.Mesh(podGeo, podMat.clone());
        pod2.position.set(faceX * 0.9, y, -0.55);
        g.add(pod2);
        pod2.userData.pod = true;
      }
      g.userData.rack = i;
      g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      scene.add(g);
      RACKS.push(g);
    }

    // 200 Blades als Instanz (20 je Rack) — Geräte-Einsübe, bündig an der Gangseite
    const bladeGeo = new THREE.BoxGeometry(0.92, 0.085, 1.24);
    blades = new THREE.InstancedMesh(bladeGeo,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.55 }), 200);
    const m = new THREE.Matrix4();
    bladeColors = new Float32Array(200 * 3);
    let b = 0;
    for (let i = 0; i < 10; i++) {
      const p = RACK_POS[i];
      const bx = p.x + (p.x < 0 ? 0.44 : -0.44);
      for (let s = 0; s < 20; s++) {
        const y = 0.35 + s * 0.172;
        m.makeTranslation(bx, y, p.z);
        blades.setMatrixAt(b, m);
        const led = Math.random();
        const c = led > 0.965 ? [0.07, 0.52, 0.45] : led > 0.905 ? [0.5, 0.3, 0.09] : [0.03, 0.1, 0.12];
        bladeColors[b * 3] = c[0]; bladeColors[b * 3 + 1] = c[1]; bladeColors[b * 3 + 2] = c[2];
        blades.setColorAt(b, new THREE.Color(c[0], c[1], c[2]));
        b++;
      }
    }
    blades.instanceMatrix.needsUpdate = true;
    if (blades.instanceColor) blades.instanceColor.needsUpdate = true;
    blades.castShadow = true;
    scene.add(blades);

    // 80 Aktuatoren als Instanz (8 je Rack, an der Gangseite)
    actuators = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.055, 0),
      new THREE.MeshBasicMaterial({ color: 0xffffff }), 80);
    actColors = new Float32Array(80 * 3);
    let a = 0;
    for (let i = 0; i < 10; i++) {
      const p = RACK_POS[i];
      const faceX = p.x < 0 ? 1 : -1;
      for (let k = 0; k < 8; k++) {
        const y = 0.6 + k * 0.42;
        const col = Math.floor(k / 4), row = k % 4;
        m.makeTranslation(p.x + faceX * (1.06 + col * 0.11), y, p.z + (row - 1.5) * 0.42);
        actuators.setMatrixAt(a, m);
        setActColor(a, 0.03, 0.34, 0.30);
        a++;
      }
    }
    actuators.instanceMatrix.needsUpdate = true;
    if (actuators.instanceColor) actuators.instanceColor.needsUpdate = true;
    scene.add(actuators);
  }

  function setActColor(i, r, g2, b2) {
    actColors[i * 3] = r; actColors[i * 3 + 1] = g2; actColors[i * 3 + 2] = b2;
    actuators.setColorAt(i, new THREE.Color(r, g2, b2));
  }
  function actuatorPulse(rackIdx, on) {
    for (let k = 0; k < 8; k++) {
      const i = rackIdx * 8 + k;
      if (on) setActColor(i, 1.0, 0.62, 0.10);
      else setActColor(i, 0.03, 0.34, 0.30);
    }
    if (actuators.instanceColor) actuators.instanceColor.needsUpdate = true;
  }

  /* ── 200 Sensorpunkte (bloomfähig) ────────────────────────── */
  let sensorPts, sensorUni;
  function buildSensorCloud() {
    const n = 200;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const siz = new Float32Array(n);
    const seed = new Float32Array(n);
    const typ = new Float32Array(n);
    const types = ['temp', 'smoke', 'o2', 'prox', 'hum', 'press', 'co2', 'gas', 'flow', 'power'];
    const palette = {
      temp: [1.0, 0.42, 0.12], smoke: [0.62, 0.66, 0.70], o2: [0.30, 0.85, 1.0], prox: [0.55, 1.0, 0.80],
      hum: [0.35, 0.70, 0.95], press: [0.75, 0.80, 0.55], co2: [0.95, 0.75, 0.25], gas: [0.85, 0.35, 0.75],
      flow: [0.20, 0.95, 0.85], power: [1.0, 0.90, 0.35]
    };
    let k = 0;
    for (let i = 0; i < 10; i++) {
      const p = RACK_POS[i];
      const faceX = p.x < 0 ? 1 : -1;
      for (const py of [3.62, 0.42]) {
        for (let t = 0; t < 10; t++) {
          const ang = (t / 10) * TAU;
          pos[k * 3] = p.x + faceX * (1.15 + Math.cos(ang) * 0.18);
          pos[k * 3 + 1] = py + Math.sin(ang) * 0.14;
          pos[k * 3 + 2] = p.z + Math.cos(ang * 1.7) * 0.62;
          const c = palette[types[t]];
          col[k * 3] = c[0]; col[k * 3 + 1] = c[1]; col[k * 3 + 2] = c[2];
          siz[k] = 3.0 + Math.random() * 2.2;
          seed[k] = Math.random();
          typ[k] = t;
          k++;
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(siz, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geo.setAttribute('aType', new THREE.BufferAttribute(typ, 1));
    sensorUni = {
      uTime: { value: 0 }, uBoost: { value: 0.35 }, uFault: { value: 0 },
      uScan: { value: 0 }, uScale: { value: 26 },
      uNoise: { value: 0 }, uFilter: { value: 0 }, uDead: { value: 0 }, uDerive: { value: 0 }
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: sensorUni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec3 aColor; attribute float aSize; attribute float aSeed; attribute float aType;
        uniform float uTime, uBoost, uFault, uScan, uScale, uNoise, uFilter, uDead, uDerive;
        varying vec3 vC; varying float vA;
        void main(){
          // Sensorrauschen: Positions-Jitter, gedämpft durch den Filter
          float nz = uNoise * (1.0 - uFilter * 0.88);
          vec3 p = position;
          p.x += sin(uTime*11.0 + aSeed*37.0) * nz * 0.055;
          p.y += cos(uTime*9.3  + aSeed*21.0) * nz * 0.055;
          p.z += sin(uTime*7.7  + aSeed*13.0) * nz * 0.045;
          vec4 mv = modelViewMatrix * vec4(p,1.0);
          float pulse = 0.55 + 0.45*sin(uTime*(1.4+aSeed*3.0)+aSeed*6.28);
          float fault = mix(1.0, step(0.72, fract(aSeed*7.3+uTime*0.7)), uFault);
          float scan = 1.0 + 0.9*smoothstep(0.86,1.0,1.0-abs(fract(position.z*0.04+uScan)-0.5)*2.0);
          // Ausgefallene Sensoren dunkel; abgeleiteter O2-Wert (Typ 2) bleibt hell
          float o2 = step(1.5, aType) * step(aType, 2.5);
          float alive = 1.0 - step(aSeed, uDead) * (1.0 - o2*uDerive);
          float flick = nz * (0.55 + 0.45*sin(uTime*17.0 + aSeed*40.0));
          vC = mix(aColor, vec3(0.62,0.64,0.68), nz*0.40);
          vC = mix(vC, vec3(0.35,1.00,0.90), uFilter*0.22);
          vA = ((0.14 + uBoost*pulse*0.75)*alive + uFilter*0.06) * fault * scan * (1.0 - flick*0.75);
          float ps = aSize*(1.0+uBoost*0.7)*(uScale/max(-mv.z,1.2)) * (0.55 + alive*0.55);
          gl_PointSize = clamp(ps, 1.0, 18.0);
          gl_Position = projectionMatrix*mv;
        }`,
      fragmentShader: `
        varying vec3 vC; varying float vA;
        void main(){
          vec2 d = gl_PointCoord-0.5;
          float r = dot(d,d);
          if(r>0.25) discard;
          float a = smoothstep(0.25,0.0,r);
          gl_FragColor = vec4(vC*(0.55+a*0.85), a*vA);
        }`
    });
    sensorPts = new THREE.Points(geo, mat);
    scene.add(sensorPts);
  }

  /* ── Abgeleiteter Wert: Bogen CO2 → O2 ─────────────────────── */
  let deriveObj, deriveLine, deriveDot, deriveCurve;
  function sensorWorld(rackIdx, ring, type) {
    const p = RACK_POS[rackIdx];
    const faceX = p.x < 0 ? 1 : -1;
    const py = ring === 0 ? 3.62 : 0.42;
    const ang = (type / 10) * TAU;
    return new THREE.Vector3(
      p.x + faceX * (1.15 + Math.cos(ang) * 0.18),
      py + Math.sin(ang) * 0.14,
      p.z + Math.cos(ang * 1.7) * 0.62
    );
  }
  function buildDerive() {
    const from = sensorWorld(FIRE_RACK, 1, 6);   // co2 · bottom ring
    const to = sensorWorld(FIRE_RACK, 0, 2);     // o2  · top ring
    const c1 = from.clone().add(new THREE.Vector3(-0.45, 0.25, 0.5));
    const c2 = to.clone().add(new THREE.Vector3(-0.55, -0.25, 0.5));
    deriveCurve = new THREE.CatmullRomCurve3([from, c1, c2, to], false, 'catmullrom', 0.4);
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(deriveCurve.getPoints(56)),
      new THREE.LineBasicMaterial({ color: 0x2ee6c0, transparent: true, opacity: 0, fog: true }));
    deriveDot = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 14),
      new THREE.MeshBasicMaterial({ color: 0xa8ffe8, transparent: true, opacity: 0, fog: true }));
    deriveLine = line;
    deriveObj = new THREE.Group();
    deriveObj.add(line); deriveObj.add(deriveDot);
    deriveObj.visible = false;
    G.derive = deriveObj;
    scene.add(deriveObj);
  }

  /* ── Staub ────────────────────────────────────────────────── */
  let dust, dustVel;
  function buildDust() {
    const n = 900;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 30;
      pos[i * 3 + 1] = Math.random() * 7.4;
      pos[i * 3 + 2] = -32 + Math.random() * 60;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    dust = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0x2f6f6c, size: 0.03, transparent: true, opacity: 0.32,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
    }));
    dustVel = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) dustVel[i] = (Math.random() - 0.5) * 0.12;
    scene.add(dust);
  }

  /* ── Feuer-Schicht: Rauch, Funken, Glut, Schockwelle ──────── */
  let smoke, smokeLife, smokeVel, embers, emberVel, emberLife, glowBox, shock, shockT;
  function buildFireFx() {
    // Rauch
    const ns = 240;
    const sp = new Float32Array(ns * 3);
    const ss = new Float32Array(ns);
    const sa = new Float32Array(ns);
    smokeLife = new Float32Array(ns);
    smokeVel = new Float32Array(ns * 3);
    for (let i = 0; i < ns; i++) resetSmoke(i, sp, smokeVel, smokeLife, true);
    const g2 = new THREE.BufferGeometry();
    g2.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    g2.setAttribute('aSize', new THREE.BufferAttribute(ss, 1));
    g2.setAttribute('aAlpha', new THREE.BufferAttribute(sa, 1));
    smoke = new THREE.Points(g2, new THREE.ShaderMaterial({
      uniforms: { uMap: { value: softSprite(true) }, uFill: { value: 0 } },
      transparent: true, depthWrite: false, blending: THREE.NormalBlending,
      vertexShader: `
        attribute float aSize; attribute float aAlpha;
        uniform float uFill;
        varying float vA;
        void main(){
          vec4 mv = modelViewMatrix*vec4(position,1.0);
          vA = aAlpha*(0.35+uFill*0.65);
          gl_PointSize = clamp(aSize*(64.0/max(-mv.z,1.1)), 1.0, 170.0);
          gl_Position = projectionMatrix*mv;
        }`,
      fragmentShader: `
        uniform sampler2D uMap; varying float vA;
        void main(){
          vec4 t = texture2D(uMap, gl_PointCoord);
          gl_FragColor = vec4(vec3(0.10,0.11,0.13)*t.r*2.4 + vec3(0.02), t.a*vA);
        }`
    }));
    smoke.frustumCulled = false;
    scene.add(smoke);

    // Funken
    const ne = 420;
    const ep = new Float32Array(ne * 3);
    const es = new Float32Array(ne);
    const ea = new Float32Array(ne);
    emberLife = new Float32Array(ne);
    emberVel = new Float32Array(ne * 3);
    for (let i = 0; i < ne; i++) resetEmber(i, ep, emberVel, emberLife);
    const g3 = new THREE.BufferGeometry();
    g3.setAttribute('position', new THREE.BufferAttribute(ep, 3));
    g3.setAttribute('aSize', new THREE.BufferAttribute(es, 1));
    g3.setAttribute('aAlpha', new THREE.BufferAttribute(ea, 1));
    embers = new THREE.Points(g3, new THREE.ShaderMaterial({
      uniforms: { uMap: { value: softSprite(false) } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute float aSize; attribute float aAlpha; varying float vA;
        void main(){
          vec4 mv = modelViewMatrix*vec4(position,1.0);
          vA = aAlpha;
          gl_PointSize = clamp(aSize*(70.0/max(-mv.z,1.0)), 1.0, 70.0);
          gl_Position = projectionMatrix*mv;
        }`,
      fragmentShader: `
        uniform sampler2D uMap; varying float vA;
        void main(){
          vec4 t = texture2D(uMap, gl_PointCoord);
          gl_FragColor = vec4(t.rgb*t.a*1.6, t.a*vA);
        }`
    }));
    embers.frustumCulled = false;
    scene.add(embers);

    // Glutwürfel am Rack
    glowBox = new THREE.Mesh(new THREE.BoxGeometry(2.35, 4.25, 1.85),
      new THREE.MeshBasicMaterial({
        color: 0xff5a1e, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
        depthWrite: false, side: THREE.BackSide
      }));
    glowBox.position.set(FIRE_AT.x, 2.05, FIRE_AT.z);
    scene.add(glowBox);

    // Schockwelle (Flashover)
    shock = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 64),
      new THREE.MeshBasicMaterial({
        color: 0xffd7a0, transparent: true, opacity: 0, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false
      }));
    shock.rotation.x = -Math.PI / 2;
    shock.position.set(FIRE_AT.x, 1.2, FIRE_AT.z);
    shock.visible = false;
    scene.add(shock);
    shockT = -1;
  }

  function resetSmoke(i, sp, vel, life, anywhere) {
    const j = i * 3;
    const spread = anywhere ? 6 : 1;
    sp[j] = FIRE_AT.x + (Math.random() - 0.5) * spread;
    sp[j + 1] = 0.4 + Math.random() * (anywhere ? 6 : 1.6);
    sp[j + 2] = FIRE_AT.z + (Math.random() - 0.5) * spread;
    vel[j] = (Math.random() - 0.5) * 0.25;
    vel[j + 1] = 0.28 + Math.random() * 0.55;
    vel[j + 2] = (Math.random() - 0.5) * 0.25;
    life[i] = Math.random();
    if (!smoke) return;
    const s = smoke.geometry.attributes.aSize, a = smoke.geometry.attributes.aAlpha;
    if (s) s.array[i] = 1.2 + Math.random() * 2.6;
    if (a) a.array[i] = anywhere ? Math.random() * 0.18 : 0;
  }

  function resetEmber(i, ep, vel, life) {
    const j = i * 3;
    ep[j] = FIRE_AT.x + (Math.random() - 0.5) * 1.5;
    ep[j + 1] = 0.3 + Math.random() * 2.6;
    ep[j + 2] = FIRE_AT.z + (Math.random() - 0.5) * 1.5;
    vel[j] = (Math.random() - 0.5) * 0.55;
    vel[j + 1] = 0.9 + Math.random() * 2.0;
    vel[j + 2] = (Math.random() - 0.5) * 0.55;
    life[i] = Math.random();
    if (!embers) return;
    const s = embers.geometry.attributes.aSize;
    if (s) s.array[i] = 0.35 + Math.random() * 0.9;
  }

  /* ── Konduit: Agent → Proxy-Hülle → Controller ────────────── */
  let conduitCurve, conduitMesh, conduitUni, packets, packetData, shell, shellUni,
      agentNode, agentCore, controllerNode, monitorNode, blockSparks, sparkData;
  const anchors = {
    agent: new THREE.Vector3(), shell: new THREE.Vector3(),
    ctrl: new THREE.Vector3(), mon: new THREE.Vector3()
  };
  function buildConduit() {
    G.conduit = new THREE.Group();
    const agentPos = new THREE.Vector3(0, 3.4, 17);
    const shellPos = new THREE.Vector3(0, 2.8, 2);
    const ctrlPos = new THREE.Vector3(0, 3.0, -27);
    anchors.agent.copy(agentPos);
    anchors.shell.copy(shellPos);
    anchors.ctrl.copy(ctrlPos);
    anchors.mon.set(4.0, 5.0, 2);

    agentCore = new THREE.Mesh(new THREE.IcosahedronGeometry(0.62, 1),
      new THREE.MeshStandardMaterial({
        color: 0x2b1b06, emissive: new THREE.Color(0xffb020), emissiveIntensity: 1.1,
        roughness: 0.4, metalness: 0.3
      }));
    agentCore.position.copy(agentPos);
    agentNode = new THREE.Group();
    agentNode.add(agentCore);
    const cage = new THREE.Mesh(new THREE.IcosahedronGeometry(1.05, 1),
      new THREE.MeshBasicMaterial({ color: 0xffb020, wireframe: true, transparent: true, opacity: 0.35 }));
    cage.position.copy(agentPos);
    agentNode.add(cage);
    agentNode.userData.cage = cage;
    G.conduit.add(agentNode);

    controllerNode = new THREE.Group();
    const monolith = new THREE.Mesh(new THREE.BoxGeometry(4.4, 5.4, 1.6),
      new THREE.MeshStandardMaterial({
        color: 0x0b1c20, emissive: new THREE.Color(0x00d2b0), emissiveIntensity: 0.16,
        roughness: 0.5, metalness: 0.7
      }));
    monolith.position.set(ctrlPos.x, 2.7, ctrlPos.z);
    const grid = new THREE.Mesh(new THREE.BoxGeometry(4.6, 5.6, 1.7),
      new THREE.MeshBasicMaterial({ color: 0x00d2b0, wireframe: true, transparent: true, opacity: 0.18 }));
    grid.position.copy(monolith.position);
    controllerNode.add(monolith, grid);
    G.conduit.add(controllerNode);

    // Leitung
    conduitCurve = new THREE.CatmullRomCurve3([
      agentPos.clone(),
      new THREE.Vector3(-1.6, 3.2, 12),
      shellPos.clone(),
      new THREE.Vector3(1.8, 3.0, -12),
      ctrlPos.clone()
    ]);
    conduitUni = { uTime: { value: 0 }, uOpacity: { value: 0.9 }, uColor: { value: new THREE.Color(0x00d2b0) } };
    conduitMesh = new THREE.Mesh(new THREE.TubeGeometry(conduitCurve, 120, 0.045, 8, false),
      new THREE.ShaderMaterial({
        uniforms: conduitUni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: `varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
        fragmentShader: `
          uniform float uTime,uOpacity; uniform vec3 uColor; varying vec2 vUv;
          void main(){
            float f = fract(vUv.x*26.0 - uTime*1.4);
            float band = smoothstep(0.55,1.0,1.0-abs(f-0.5)*2.0);
            float base = 0.08 + band*0.40;
            gl_FragColor = vec4(uColor*base, base*uOpacity);
          }`
      }));
    G.conduit.add(conduitMesh);

    // Proxy-Hülle (Fresnel + Scan)
    shellUni = {
      uTime: { value: 0 }, uOpacity: { value: 0 },
      uEdge: { value: new THREE.Color(0x8ff3e4) }, uCore: { value: new THREE.Color(0x00322c) },
      uHit: { value: 0 }
    };
    shell = new THREE.Mesh(new THREE.IcosahedronGeometry(2.1, 3), new THREE.ShaderMaterial({
      uniforms: shellUni, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        varying vec3 vN; varying vec3 vP;
        void main(){
          vec4 mv = modelViewMatrix*vec4(position,1.0);
          vN = normalize(normalMatrix*normal); vP = position;
          gl_Position = projectionMatrix*mv;
        }`,
      fragmentShader: `
        uniform float uTime,uOpacity,uHit; uniform vec3 uEdge,uCore;
        varying vec3 vN; varying vec3 vP;
        void main(){
          float f = pow(1.0-abs(dot(normalize(vN), normalize(-vP*0.0+vec3(0.0,0.0,1.0)))), 2.0);
          float fres = pow(1.0-clamp(abs(dot(normalize(vN),vec3(0.0,0.0,1.0))),0.0,1.0),2.2);
          float lat = 0.12*step(0.93, fract(vP.y*3.0+uTime*0.5));
          float scan = 0.10*smoothstep(0.9,1.0,fract(vP.y*1.2-uTime*0.35));
          float a = min(0.34, fres*0.30 + lat + scan + uHit*0.24)*uOpacity;
          vec3 c = mix(uCore, uEdge, fres+uHit);
          gl_FragColor = vec4(c*(0.22+fres*0.55+uHit*0.5), a);
        }`
    }));
    shell.position.copy(shellPos);
    G.conduit.add(shell);
    const shellWire = new THREE.Mesh(new THREE.IcosahedronGeometry(2.18, 1),
      new THREE.MeshBasicMaterial({ color: 0x00d2b0, wireframe: true, transparent: true, opacity: 0 }));
    shellWire.position.copy(shellPos);
    shellWire.userData.wire = true;
    G.conduit.add(shellWire);
    G.conduit.userData.shellWire = shellWire;
    G.conduit.userData.shellPos = shellPos;

    // Monitor-Knoten (lauscht nur)
    monitorNode = new THREE.Group();
    const eye = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0),
      new THREE.MeshStandardMaterial({
        color: 0x06231f, emissive: new THREE.Color(0x2fd6bd), emissiveIntensity: 0.55,
        roughness: 0.3, metalness: 0.4
      }));
    eye.position.set(4.0, 5.0, 2);
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 5.0, 6),
      new THREE.MeshStandardMaterial({ color: 0x123135, roughness: 0.6, metalness: 0.6 }));
    st.position.set(4.0, 2.5, 2);
    monitorNode.add(eye, st);
    monitorNode.userData.eye = eye;
    G.conduit.add(monitorNode);

    // Pakete
    packetData = [];
    const NP = 46;
    packets = new THREE.InstancedMesh(new THREE.BoxGeometry(0.13, 0.13, 0.34),
      new THREE.MeshBasicMaterial({ color: 0xffffff }), NP);
    for (let i = 0; i < NP; i++) {
      packetData.push({
        u: Math.random(), sp: 0.055 + Math.random() * 0.075,
        blocked: Math.random() < 0.42, dead: 0, s: 1
      });
      packets.setColorAt(i, new THREE.Color(0.12, 0.55, 0.50));
    }
    if (packets.instanceColor) packets.instanceColor.needsUpdate = true;
    G.conduit.add(packets);

    // Block-Funken
    sparkData = [];
    const NS = 70;
    const spos = new Float32Array(NS * 3);
    const ssz = new Float32Array(NS);
    const sal = new Float32Array(NS);
    for (let i = 0; i < NS; i++) { spos[i * 3 + 1] = -999; ssz[i] = 0.4; sal[i] = 0; sparkData.push(new THREE.Vector3()); }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(spos, 3));
    sg.setAttribute('aSize', new THREE.BufferAttribute(ssz, 1));
    sg.setAttribute('aAlpha', new THREE.BufferAttribute(sal, 1));
    blockSparks = new THREE.Points(sg, embers.material.clone());
    blockSparks.frustumCulled = false;
    G.conduit.add(blockSparks);

    G.conduit.visible = false;
    scene.add(G.conduit);
  }

  /* ── Personen ─────────────────────────────────────────────── */
  let people = [], evacOn = 0;
  function buildPeople() {
    G.people = new THREE.Group();
    const bodyMat = () => new THREE.MeshStandardMaterial({
      color: 0x0b2a2c, emissive: new THREE.Color(0x8ff3e4), emissiveIntensity: 0.45,
      roughness: 0.5, metalness: 0.2
    });
    const spots = [[-3.4, -6], [-1.8, 4], [2.4, -10], [3.0, 6], [-2.6, 12], [1.2, -1]];
    for (const [x, z] of spots) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.9, 8), bodyMat());
      body.position.y = 0.45;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 10), bodyMat());
      head.position.y = 1.02;
      g.add(body, head);
      g.position.set(x, 0, z);
      g.userData = { home: new THREE.Vector3(x, 0, z), phase: Math.random() * TAU, trapped: false };
      G.people.add(g);
      people.push(g);
    }
    G.people.visible = false;
    scene.add(G.people);
  }

  /* ── Merkle-Audit-Kette ───────────────────────────────────── */
  let chain = [], chainLine;
  function buildChain() {
    G.chain = new THREE.Group();
    const y = 5.6, z = -4;
    for (let i = 0; i < 8; i++) {
      const x = -7 + i * 2;
      const cube = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.55),
        new THREE.MeshStandardMaterial({
          color: 0x06201d, emissive: new THREE.Color(0x00d2b0), emissiveIntensity: 0.05,
          roughness: 0.35, metalness: 0.5
        }));
      cube.position.set(x, y, z);
      cube.rotation.set(0.4, 0.4, 0);
      G.chain.add(cube);
      chain.push(cube);
      if (i < 7) {
        const line = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.02, 0.02),
          new THREE.MeshBasicMaterial({ color: 0x00d2b0, transparent: true, opacity: 0.5 }));
        line.position.set(x + 1, y, z);
        G.chain.add(line);
      }
    }
    G.chain.visible = false;
    scene.add(G.chain);
  }

  /* ── Daten-Lattice (Szene Sensorium) ──────────────────────── */
  let lattice, latticeUni;
  function buildLattice() {
    G.lattice = new THREE.Group();
    const pts = [];
    const cols = [];
    const cA = [0.05, 0.6, 0.52], cB = [1.0, 0.55, 0.14];
    for (let i = 0; i < 10; i++) {
      const p = RACK_POS[i];
      const faceX = p.x < 0 ? 1 : -1;
      for (const py of [3.62, 0.42]) {
        for (let t = 0; t < 4; t++) {
          const from = new THREE.Vector3(p.x + faceX * 1.15, py, p.z + (t - 1.5) * 0.3);
          const to = new THREE.Vector3(0, 6.85, -20 + i * 4 + t * 0.4);
          pts.push(from.x, from.y, from.z, to.x, to.y, to.z);
          const pick = Math.random() > 0.8 ? cB : cA;
          cols.push(pick[0], pick[1], pick[2], pick[0] * 0.2, pick[1] * 0.2, pick[2] * 0.2);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    latticeUni = { uTime: { value: 0 }, uOpacity: { value: 0 } };
    lattice = new THREE.LineSegments(g, new THREE.ShaderMaterial({
      uniforms: latticeUni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec3 color; uniform float uTime;
        varying vec3 vC; varying float vT; varying vec2 vUv2;
        void main(){
          vC = color;
          vT = position.y;
          vUv2 = vec2(position.z, position.y);
          gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);
        }`,
      fragmentShader: `
        uniform float uTime,uOpacity; varying vec3 vC; varying float vT;
        void main(){
          float p = 0.35+0.65*abs(sin(uTime*1.2+vT*0.7));
          gl_FragColor = vec4(vC*1.6, uOpacity*p*0.5);
        }`
    }));
    G.lattice.add(lattice);
    G.lattice.visible = false;
    scene.add(G.lattice);
  }

  /* ── Postprocessing ───────────────────────────────────────── */
  function setupPost() {
    try {
      if (!THREE.EffectComposer || !THREE.UnrealBloomPass) { usePost = false; return; }
      const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, {
        minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat
      });
      composer = new THREE.EffectComposer(renderer, rt);
      composer.addPass(new THREE.RenderPass(scene, camera));
      bloomPass = new THREE.UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.22, 0.4, 0.8);
      composer.addPass(bloomPass);
      if (THREE.GammaCorrectionShader) {
        gammaPass = new THREE.ShaderPass(THREE.GammaCorrectionShader);
        composer.addPass(gammaPass);
      }
      if (THREE.ShaderPass) {
        // Miniatur-Optik: winzige Unschärfe zu den Bildrändern hin, Mitte bleibt knackscharf
        edgePass = new THREE.ShaderPass({
          uniforms: {
            tDiffuse: { value: null },
            uAmount: { value: 0.0028 },
            uInner: { value: 0.26 },
            uOuter: { value: 1.02 },
            uAspect: { value: innerWidth / innerHeight }
          },
          vertexShader: [
            'varying vec2 vUv;',
            'void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }'
          ].join('\n'),
          fragmentShader: [
            'uniform sampler2D tDiffuse;',
            'uniform float uAmount, uInner, uOuter, uAspect;',
            'varying vec2 vUv;',
            'void main(){',
            '  vec2 c = vUv - 0.5;',
            '  float d = length(vec2(c.x * uAspect, c.y));',
            '  float k = clamp((d - uInner) / max(0.001, uOuter - uInner), 0.0, 1.0);',
            '  float r = uAmount * k * k;',
            '  vec4 s = texture2D(tDiffuse, vUv);',
            '  if (r < 0.00025) { gl_FragColor = s; return; }',
            '  vec2 ox = vec2(r / uAspect, 0.0), oy = vec2(0.0, r), od = vec2(r * 0.72 / uAspect, r * 0.72);',
            '  vec4 a = s * 0.28;',
            '  a += texture2D(tDiffuse, vUv + ox) * 0.12;',
            '  a += texture2D(tDiffuse, vUv - ox) * 0.12;',
            '  a += texture2D(tDiffuse, vUv + oy) * 0.12;',
            '  a += texture2D(tDiffuse, vUv - oy) * 0.12;',
            '  a += texture2D(tDiffuse, vUv + od) * 0.06;',
            '  a += texture2D(tDiffuse, vUv - od) * 0.06;',
            '  a += texture2D(tDiffuse, vUv + vec2(od.x, -od.y)) * 0.06;',
            '  a += texture2D(tDiffuse, vUv - vec2(od.x, -od.y)) * 0.06;',
            '  gl_FragColor = a;',
            '}'
          ].join('\n')
        });
        composer.addPass(edgePass);
      }
      if (THREE.FXAAShader) {
        fxaaPass = new THREE.ShaderPass(THREE.FXAAShader);
        fxaaPass.material.uniforms['resolution'].value.set(1 / (innerWidth * 1.5), 1 / (innerHeight * 1.5));
        composer.addPass(fxaaPass);
      }
    } catch (e) { usePost = false; composer = null; }
  }

  /* ═══════════════ STATE / API ═══════════════ */
  const state = {
    firePhase: 'none',
    fireLevel: 0,          // geglättet 0..1
    fireTarget: 0,
    smokeFill: 0,
    doors: 0,
    shakeAmt: 0,
    time: 0,
    telemetry: { temp: 23.4, smoke: 0.1, o2: 20.9, co2: 420, dose: 0, occ: 1 },
    heat: new Array(10).fill(0),
    groupT: { conduit: 0, people: 0, chain: 0, lattice: 0 },
    groupA: { conduit: 0, people: 0, chain: 0, lattice: 0 },
    alarm: 0,
    blockPulse: 0,
    // Guard-Features
    noise: 0, filter: 0, dead: 0, derive: 0, blockAll: 0, blockCd: 0,
    // Regie: ein Abschnitt im Fokus, der Rest wird unwichtig
    focusX: 0, focusZ: 6, focusAmt: 0, focusR: 11, focusW: new Array(10).fill(1)
  };
  const PHASE = {
    none: 0, ignition: 0.18, smouldering: 0.42, flaming: 0.8, flashover: 1.0, burnt: 0.34, suppressed: 0.1
  };

  function setFire(phase) {
    if (!(phase in PHASE)) phase = 'none';
    state.firePhase = phase;
    state.fireTarget = PHASE[phase];
    if (phase === 'flashover') {
      state.shakeAmt = Math.max(state.shakeAmt, 1);
      shockT = 0;
      shock.visible = true;
    }
    api.heat[FIRE_RACK] = PHASE[phase];
  }

  function flashover() { setFire('flashover'); }

  function setGroup(name, on) { if (name in state.groupA) state.groupA[name] = on ? 1 : 0; }
  function setDoors(v) { state.doors = Math.max(0, Math.min(1, v)); }
  function shake(a) { state.shakeAmt = Math.min(1.6, state.shakeAmt + a); }
  function pulseBlock() { shellUni.uHit.value = Math.max(shellUni.uHit.value, 0.7); state.blockPulse = 1; }

  function project(v) {
    const p = v.clone().project(camera);
    return {
      x: (p.x * 0.5 + 0.5) * innerWidth,
      y: (-p.y * 0.5 + 0.5) * innerHeight,
      z: p.z, visible: p.z < 1,
      dist: camera.position.distanceTo(v)
    };
  }

  function applyPixelRatio() {
    // Pixelbudget: hält die Framerate auf großen Displays und schwacher GPU
    const maxPx = quality === 0 ? 1.2e6 : quality === 1 ? 2.2e6 : 3.6e6;
    const css = Math.max(1, innerWidth * innerHeight);
    const r = Math.min(devicePixelRatio || 1, Math.sqrt(maxPx / css));
    renderer.setPixelRatio(Math.max(0.65, r));
  }

  function setQuality(q) {
    quality = q;
    applyPixelRatio();
    if (bloomPass) bloomPass.enabled = q >= 1;
    if (fxaaPass) fxaaPass.enabled = q >= 1;
    if (edgePass) edgePass.enabled = q >= 1;
    if (dust) dust.visible = q >= 1;
    renderer.shadowMap.enabled = q >= 1;
  }

  /* ═══════════════ TICK ═══════════════ */
  const tmpM = new THREE.Matrix4();
  const tmpV = new THREE.Vector3();
  const tmpQ = new THREE.Quaternion();
  const tmpS = new THREE.Vector3(1, 1, 1);
  const lookHelper = new THREE.Object3D();

  function tick(dt, t) {
    dt = Math.min(dt, 0.05);
    state.time += dt;
    clock = t;

    // geglättete Zustände
    state.fireLevel += (state.fireTarget - state.fireLevel) * Math.min(1, dt * 1.6);
    state.smokeFill = state.fireLevel;
    for (const k in state.groupT) {
      state.groupT[k] += (state.groupA[k] - state.groupT[k]) * Math.min(1, dt * 2.6);
    }

    // ── Feuer
    const fl = state.fireLevel;
    fireLight.intensity = fl * (13 + Math.sin(t * 9.3) * 4 + Math.sin(t * 21.7) * 2.5);
    fireLight.color.setRGB(1.0, 0.30 + (1 - fl) * 0.24, 0.09);
    fireLight.position.set(
      FIRE_AT.x - 1.2 + Math.sin(t * 1.7) * 0.2,
      1.4 + fl * 1.8,
      FIRE_AT.z + Math.cos(t * 1.3) * 0.2
    );
    glowBox.material.opacity = fl * 0.38;
    glowBox.scale.setScalar(1 + fl * 0.06 + Math.sin(t * 6.5) * 0.012);
    // ── Regie: ein Abschnitt ist wichtig, der Rest wird unwichtig ──
    const fa = state.focusAmt;
    const wOf = (x, z) => {
      const d = Math.hypot(x - state.focusX, z - state.focusZ);
      return 1 - fa * Math.max(0, Math.min(1, (d - 2.4) / state.focusR));
    };
    for (let i = 0; i < 10; i++) {
      const p = RACK_POS[i], w = wOf(p.x, p.z);
      state.focusW[i] = w;
      rackMats[i].color.copy(rackBase).multiplyScalar(0.22 + 0.78 * w);
      ledMats[i].color.copy(ledBase).multiplyScalar(0.14 + 0.86 * w);
    }
    if (blades && blades.instanceColor && t - lastBladeDim > 0.22) {
      lastBladeDim = t;
      for (let i = 0; i < 200; i++) {
        const k = 0.2 + 0.8 * state.focusW[(i / 20) | 0];
        tmpCol.setRGB(bladeColors[i * 3] * k, bladeColors[i * 3 + 1] * k, bladeColors[i * 3 + 2] * k);
        blades.setColorAt(i, tmpCol);
      }
      blades.instanceColor.needsUpdate = true;
    }
    if (hemiLight) {
      hemiLight.intensity = 0.85 * (1 - fa * 0.60);
      keyLight.intensity = 0.85 * (1 - fa * 0.52);
      fillLight.intensity = 0.45 * (1 - fa * 0.72);
      focusSpot.intensity = fa * 8.5;
      focusSpot.position.set(state.focusX * 0.55, 7.2, state.focusZ + 1.4);
      focusTarget.position.set(state.focusX, 1.9, state.focusZ);
    }
    scene.fog.density = 0.0165 + fa * 0.013 + state.smokeFill * 0.028;
    if (edgePass) edgePass.material.uniforms['uAmount'].value = 0.0022 + fa * 0.0026;

    const rm = rackMats[FIRE_RACK];
    const heatC = state.firePhase === 'burnt' ? 0x120a08 : 0xff4a1c;
    rm.emissive.setHex(heatC);
    rm.emissiveIntensity = state.firePhase === 'burnt' ? fl * 0.12 : fl * 0.5;
    for (let i = 0; i < 10; i++) {
      const d = Math.abs(i - FIRE_RACK);
      state.heat[i] = Math.max(0, fl * (d === 0 ? 1 : 0.42 / d));
    }

    // Rauch
    if (smoke) {
      const sp = smoke.geometry.attributes.position.array;
      const sa = smoke.geometry.attributes.aAlpha.array;
      const ss = smoke.geometry.attributes.aSize.array;
      const rate = fl;
      for (let i = 0; i < sa.length; i++) {
        const j = i * 3;
        smokeLife[i] += dt * (0.16 + rate * 0.42);
        if (smokeLife[i] > 1) { smokeLife[i] = 0; resetSmoke(i, sp, smokeVel, smokeLife, false); }
        sp[j] += smokeVel[j] * dt + Math.sin(t * 0.6 + i) * 0.004;
        sp[j + 1] += smokeVel[j + 1] * dt * (0.4 + rate);
        sp[j + 2] += smokeVel[j + 2] * dt;
        const life = smokeLife[i];
        sa[i] = Math.sin(life * Math.PI) * (0.015 + rate * 0.62);
        ss[i] = 1.1 + life * 4.4;
      }
      smoke.geometry.attributes.position.needsUpdate = true;
      smoke.geometry.attributes.aAlpha.needsUpdate = true;
      smoke.geometry.attributes.aSize.needsUpdate = true;
      smoke.material.uniforms.uFill.value = rate;
    }

    // Funken
    if (embers) {
      const ep = embers.geometry.attributes.position.array;
      const ea = embers.geometry.attributes.aAlpha.array;
      for (let i = 0; i < ea.length; i++) {
        const j = i * 3;
        if (fl < 0.05) { ea[i] = 0; continue; }
        emberLife[i] += dt * (0.5 + fl);
        if (emberLife[i] > 1) { emberLife[i] = 0; resetEmber(i, ep, emberVel, emberLife); }
        ep[j] += emberVel[j] * dt + Math.sin(t * 3 + i) * 0.008;
        ep[j + 1] += emberVel[j + 1] * dt;
        ep[j + 2] += emberVel[j + 2] * dt + Math.cos(t * 2.4 + i) * 0.008;
        emberVel[j + 1] -= dt * 0.35;
        ea[i] = Math.sin(emberLife[i] * Math.PI) * fl * 0.95;
      }
      embers.geometry.attributes.position.needsUpdate = true;
      embers.geometry.attributes.aAlpha.needsUpdate = true;
    }

    // Schockwelle
    if (shockT >= 0) {
      shockT += dt;
      const k = shockT / 1.25;
      if (k >= 1) { shockT = -1; shock.visible = false; shock.material.opacity = 0; }
      else {
        const s = 0.5 + k * 26;
        shock.scale.set(s, s, s);
        shock.material.opacity = (1 - k) * 0.85;
        shock.position.y = 1.2 + k * 2.4;
      }
    }

    // ── Alarm / Evakuierung
    state.alarm = Math.max(0, Math.min(1, state.alarm));
    for (const s of evacStrips) {
      const base = state.alarm > 0.05
        ? [1.0, 0.62, 0.08]
        : [0.05, 0.28, 0.26];
      const pulse = state.alarm > 0.05 ? (0.55 + 0.45 * Math.sin(t * 5.5)) : 1;
      s.material.color.setRGB(base[0] * pulse, base[1] * pulse, base[2] * pulse);
    }
    alarmLight.intensity = state.alarm * (7 + Math.sin(t * 5.5) * 4);
    for (let i = 0; i < ceilBars.length; i++) {
      const b = ceilBars[i];
      const dim = (1 - state.fireLevel * 0.55) * (0.18 + 0.82 * wOf(0, b.position.z));
      b.material.color.setRGB(0.03 * dim, 0.30 * dim, 0.27 * dim);
    }
    for (const p of stripLights) p.intensity = 0.35 * (1 - state.fireLevel * 0.6) * (0.15 + 0.85 * wOf(0, p.position.z));

    // ── Sensorpunkte / Lattice
    sensorUni.uTime.value = t;
    sensorUni.uBoost.value = (0.35 + state.groupT.lattice * 0.75 + state.fireLevel * 0.35) * (1 - fa * 0.45);
    sensorUni.uFault.value = state.groupT.lattice;
    sensorUni.uScan.value = t * 0.045;
    sensorUni.uNoise.value = state.noise;
    sensorUni.uFilter.value = state.filter;
    sensorUni.uDead.value = state.dead;
    sensorUni.uDerive.value = state.derive;

    // ── Abgleichung CO2 → O2
    if (deriveObj) {
      deriveObj.visible = state.derive > 0.02;
      if (deriveObj.visible) {
        const dv = state.derive;
        deriveLine.material.opacity = 0.26 + 0.55 * dv;
        deriveDot.material.opacity = 0.95 * dv;
        const u = (t * 0.40) % 1;
        deriveDot.position.copy(deriveCurve.getPointAt(u));
        deriveDot.scale.setScalar(0.85 + 0.5 * Math.abs(Math.sin(t * 2.6)));
      }
    }
    if (lattice) {
      latticeUni.uTime.value = t;
      latticeUni.uOpacity.value = state.groupT.lattice;
      G.lattice.visible = state.groupT.lattice > 0.02;
    }

    // Blades: einige LEDs blinken
    if (blades && Math.floor(t * 12) % 2 === 0) {
      const i = Math.floor(Math.random() * 200);
      const on = Math.random() > 0.84;
      const c = on ? [0.08, 0.55, 0.48] : [0.03, 0.1, 0.12];
      bladeColors[i * 3] = c[0]; bladeColors[i * 3 + 1] = c[1]; bladeColors[i * 3 + 2] = c[2];
      blades.setColorAt(i, new THREE.Color(c[0], c[1], c[2]));
      blades.instanceColor.needsUpdate = true;
    }

    // ── Türen
    const d = state.doors;
    doorL.position.x = -d * 6.6;
    doorR.position.x = d * 6.6;

    // ── Konduit
    const cg = state.groupT.conduit;
    G.conduit.visible = cg > 0.02;
    if (cg > 0.02) {
      conduitUni.uTime.value = t;
      conduitUni.uOpacity.value = cg;
      shellUni.uTime.value = t;
      shellUni.uOpacity.value = cg;
      shellUni.uHit.value = Math.max(0, shellUni.uHit.value - dt * 2.2);
      shell.rotation.y += dt * 0.18;
      shellWireRotate(dt);
      agentCore.rotation.y += dt * 0.5;
      agentCore.rotation.x += dt * 0.22;
      agentNode.userData.cage.rotation.y -= dt * 0.3;
      agentNode.userData.cage.material.opacity = 0.35 * cg * (0.7 + 0.3 * Math.sin(t * 3));
      agentCore.material.emissiveIntensity = 1.0 + Math.sin(t * 4.2) * 0.35;
      monitorNode.userData.eye.rotation.y += dt * 0.9;
      monitorNode.userData.eye.material.emissiveIntensity = 0.6 + Math.sin(t * 2.4) * 0.4;
      controllerNode.children[1].rotation.y += dt * 0.05;
      G.conduit.userData.shellWire.material.opacity = 0.16 * cg * (0.6 + 0.4 * Math.sin(t * 1.6));
      G.conduit.userData.shellWire.rotation.y -= dt * 0.12;
      updatePackets(dt, cg);
      updateSparks(dt);
    }

    // ── Personen
    G.people.visible = state.groupT.people > 0.02;
    if (state.groupT.people > 0.02) {
      for (const p of people) {
        const u = p.userData;
        if (u.trapped) {
          p.position.x = u.home.x + Math.sin(t * 9 + u.phase) * 0.05;
          p.position.z = u.home.z;
          p.children[0].material.emissive.setRGB(1.0, 0.28, 0.12);
          p.children[1].material.emissive.setRGB(1.0, 0.28, 0.12);
          continue;
        }
        if (evacOn > 0.5) {
          const target = u.home.clone().setX(u.home.x * 0.2).setZ(24);
          tmpV.copy(target);
          p.position.lerp(tmpV, dt * 0.55);
          p.children[0].material.emissive.setRGB(0.55, 1.0, 0.75);
          p.children[1].material.emissive.setRGB(0.55, 1.0, 0.75);
        } else {
          tmpV.copy(u.home).add(new THREE.Vector3(Math.sin(t * 0.35 + u.phase) * 0.7, 0, Math.cos(t * 0.28 + u.phase) * 0.9));
          p.position.lerp(tmpV, dt * 0.9);
          p.children[0].material.emissive.setRGB(0.5, 0.95, 0.88);
          p.children[1].material.emissive.setRGB(0.5, 0.95, 0.88);
        }
        p.rotation.y = Math.sin(t * 0.5 + u.phase) * 0.6;
      }
    }

    // ── Merkle-Kette
    G.chain.visible = state.groupT.chain > 0.02;
    if (state.groupT.chain > 0.02) {
      for (let i = 0; i < chain.length; i++) {
        const c = chain[i];
        const f = Math.max(0, Math.min(1, state.groupT.chain * 3 - i * 0.5));
        const pulse = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.1 - i * 0.5));
        c.material.emissiveIntensity = f * (0.25 + pulse * 1.15);
        c.rotation.y += dt * (0.2 + i * 0.02);
        c.scale.setScalar(0.7 + f * 0.3 + pulse * 0.06);
      }
    }

    // ── Staub
    if (dust && dust.visible) {
      const dp = dust.geometry.attributes.position.array;
      for (let i = 0; i < dp.length; i += 3) {
        dp[i] += dustVel[i] * dt;
        dp[i + 1] += (dustVel[i + 1] + state.fireLevel * 0.6) * dt;
        dp[i + 2] += dustVel[i + 2] * dt;
        if (dp[i + 1] > 7.6) dp[i + 1] = 0.05;
        if (dp[i] > 15) dp[i] = -15; else if (dp[i] < -15) dp[i] = 15;
      }
      dust.geometry.attributes.position.needsUpdate = true;
      dust.material.color.setRGB(
        0.10 + state.fireLevel * 0.55,
        0.30 + state.fireLevel * 0.10,
        0.30 - state.fireLevel * 0.12
      );
    }

    // Shake abklingen lassen
    state.shakeAmt = Math.max(0, state.shakeAmt - dt * 1.6);
    state.blockCd = Math.max(0, state.blockCd - dt);
  }

  function shellWireRotate(dt) {
    const w = G.conduit.userData.shellWire;
    if (w) w.rotation.x += dt * 0.08;
  }

  function updatePackets(dt, opacity) {
    const NP = packetData.length;
    for (let i = 0; i < NP; i++) {
      const pd = packetData[i];
      pd.u += pd.sp * dt;
      if (pd.dead > 0) {
        pd.dead -= dt;
        pd.s = Math.max(0, pd.dead / 0.35);
        if (pd.dead <= 0) { pd.u = 0; pd.dead = 0; pd.s = 1; pd.blocked = Math.random() < 0.42; pd.sp = 0.055 + Math.random() * 0.075; }
      } else if (pd.u > 1) {
        pd.u = 0; pd.s = 1;
      }
      // Blocken an der Hülle
      const shellU = 0.5;
      if ((pd.blocked || state.blockAll > 0.5) && pd.dead === 0 && pd.u >= shellU) {
        pd.dead = 0.35;
        if (state.blockCd <= 0) {
          state.blockCd = 1.1;
          spawnSpark(conduitCurve.getPointAt(shellU));
          pulseBlock();
          state.shakeAmt = Math.min(0.5, state.shakeAmt + 0.12);
        }
      }
      const p = conduitCurve.getPointAt(Math.min(pd.u, 0.999));
      const tan = conduitCurve.getTangentAt(Math.min(pd.u, 0.999));
      lookHelper.position.copy(p);
      lookHelper.lookAt(p.clone().add(tan));
      tmpQ.copy(lookHelper.quaternion);
      const s = pd.s * opacity;
      tmpS.set(s, s, s);
      tmpM.compose(p, tmpQ, tmpS);
      packets.setMatrixAt(i, tmpM);
      const hot = pd.dead > 0;
      packets.setColorAt(i, new THREE.Color(
        hot ? 0.95 : 0.10, hot ? 0.28 : 0.62 * opacity, hot ? 0.14 : 0.55 * opacity
      ));
    }
    packets.instanceMatrix.needsUpdate = true;
    if (packets.instanceColor) packets.instanceColor.needsUpdate = true;
  }

  let sparkCursor = 0;
  function spawnSpark(pos) {
    for (let n = 0; n < 10; n++) {
      const i = sparkCursor % sparkData.length;
      sparkCursor++;
      const a = blockSparks.geometry.attributes.position.array;
      a[i * 3] = pos.x; a[i * 3 + 1] = pos.y; a[i * 3 + 2] = pos.z;
      const v = sparkData[i];
      v.set((Math.random() - 0.5) * 3.2, (Math.random() - 0.5) * 3.2, (Math.random() - 0.5) * 3.2);
      blockSparks.geometry.attributes.aAlpha.array[i] = 1;
    }
  }
  function updateSparks(dt) {
    const a = blockSparks.geometry.attributes.position.array;
    const al = blockSparks.geometry.attributes.aAlpha.array;
    for (let i = 0; i < al.length; i++) {
      if (al[i] <= 0) continue;
      al[i] -= dt * 2.2;
      const v = sparkData[i];
      a[i * 3] += v.x * dt; a[i * 3 + 1] += v.y * dt; a[i * 3 + 2] += v.z * dt;
      v.multiplyScalar(0.92);
    }
    blockSparks.geometry.attributes.position.needsUpdate = true;
    blockSparks.geometry.attributes.aAlpha.needsUpdate = true;
  }

  /* ── Render ───────────────────────────────────────────────── */
  function render(shakeOffset) {
    if (usePost && composer) composer.render();
    else renderer.render(scene, camera);
  }

  function resize() {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    applyPixelRatio();
    renderer.setSize(innerWidth, innerHeight);
    if (composer) {
      composer.setSize(innerWidth, innerHeight);
      if (bloomPass) bloomPass.setSize(innerWidth, innerHeight);
      if (fxaaPass) fxaaPass.material.uniforms['resolution'].value.set(1 / (innerWidth * 1.5), 1 / (innerHeight * 1.5));
      if (edgePass) edgePass.material.uniforms['uAspect'].value = innerWidth / innerHeight;
    }
  }

  /* ── öffentliche API ──────────────────────────────────────── */
  const api = {
    init, tick, render, resize, project, setQuality,
    setFire, flashover, setGroup, setDoors, shake, pulseBlock, actuatorPulse,
    setEvac(on) { evacOn = on ? 1 : 0; },
    setNoise(v) { state.noise = Math.max(0, Math.min(1, v)); },
    setFilter(v) { state.filter = Math.max(0, Math.min(1, v)); },
    setDropout(v) { state.dead = Math.max(0, Math.min(1, v)); },
    setDerived(v) { state.derive = Math.max(0, Math.min(1, v)); },
    setBlockAll(on) { state.blockAll = on ? 1 : 0; },
    sensorWorld,
    setTrapped(on) { people.forEach((p, i) => { p.userData.trapped = !!on && i < 2; }); },
    get state() { return state; },
    get camera() { return camera; },
    get heat() { return state.heat; },
    get telemetry() { return state.telemetry; },
    setTelemetry(o) { Object.assign(state.telemetry, o); },
    rackWorld(i) { return RACK_POS[i].clone().setY(2); },
    get scene() { return scene; },
    get racks() { return RACKS; },
    rackPos(i) { return RACK_POS[i].clone(); },
    anchors,
    hallBounds: { x: 15, z0: -33, z1: 30 },
    get quality() { return quality; },
    get post() { return !!(usePost && composer); }
  };
  global.WORLD = api;
})(window);
