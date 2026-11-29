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

  let renderer, scene, camera, composer, bloomPass, fxaaPass, gammaPass;
  let usePost = true, quality = 2;
  let clock = 0;

  /* ── Gruppen, pro Szene ein-/ausgeblendet ─────────────────── */
  const G = {};

  /* ── Material/Texture-Helfer ──────────────────────────────── */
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
    renderer.setClearColor(0x090f15, 1);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;

    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x101820, 0.012);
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
    if (global.DETAIL) global.DETAIL.build(api);
    buildEnvironment();
    setupPost();
    return true;
  }

  /* ── Licht ────────────────────────────────────────────────── */
  let fireLight, alarmLight, stripLights = [];
  const tmpCol = new THREE.Color();
  let lastBladeDim = 0;
  let hemiLight, keyLight, fillLight, focusSpot, focusTarget;
  function buildLights() {
    hemiLight = new THREE.HemisphereLight(0xd8e5f1, 0x333a41, 0.53);
    scene.add(hemiLight);
    keyLight = new THREE.DirectionalLight(0xfff4e5, 1.05);
    keyLight.position.set(-8, 18, 11);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1536, 1536);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 60;
    keyLight.shadow.camera.left = -22;
    keyLight.shadow.camera.right = 22;
    keyLight.shadow.camera.top = 22;
    keyLight.shadow.camera.bottom = -22;
    keyLight.shadow.bias = -0.00035;
    keyLight.shadow.normalBias = 0.023;
    keyLight.shadow.radius = 2;
    scene.add(keyLight);
    fillLight = new THREE.DirectionalLight(0xa5c5f0, 0.43);
    fillLight.position.set(-10, 8, -18);
    scene.add(fillLight);

    fireLight = new THREE.PointLight(0xff5a1e, 0, 24, 2.1);
    fireLight.position.set(FIRE_AT.x - 1.4, 2.0, FIRE_AT.z);
    scene.add(fireLight);

    alarmLight = new THREE.PointLight(0xffb020, 0, 26, 2);
    alarmLight.position.set(0, 4.4, 2);
    scene.add(alarmLight);

    for (const z of [-16, -4, 8, 20]) {
      const p = new THREE.PointLight(0xf5f7ff, 1.26, 17, 1.6);
      p.position.set(0, 5.4, z);
      scene.add(p);
      stripLights.push(p);
    }

    // Regie-Licht: eine weiche Lampe, die dem fokussierten Abschnitt folgt
    focusTarget = new THREE.Object3D();
    scene.add(focusTarget);
    focusSpot = new THREE.SpotLight(0xf0f6ff, 0, 22, 0.68, 0.95, 1.2);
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
    sky.addColorStop(0, '#777f84');
    sky.addColorStop(0.42, '#56616a');
    sky.addColorStop(0.55, '#394044');
    sky.addColorStop(1, '#4c4946');
    x.fillStyle = sky;
    x.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 8; i++) {
      x.fillStyle = 'rgba(221,231,241,.3)';
      x.fillRect(i * 32, 27, 20, 12);
      x.fillStyle = '#fff9ec';
      x.fillRect(i * 32 + 2, 30, 16, 3);
    }
    x.fillStyle = '#b8c2c9';
    x.fillRect(23, 50, 37, 11);
    x.fillRect(153, 57, 20, 8);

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
      m.envMapIntensity = o === floorMesh ? 0.29 : (m.metalness > 0.45 ? 0.52 : 0.24);
    });
  }

  /* ── Hülle: Boden, Wände, Decke, Glastrennwand + Türen ────── */
  let doorL, doorR, evacStrips = [], ceilBars = [];
  let floorMesh;
  function buildShell() {
    const floorMat = new THREE.MeshStandardMaterial({
      ...HALL_SURFACES.floor(), color: 0x687077, bumpScale: 0.013, roughness: 0.65, metalness: 0.12
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(34, 62), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.z = -2;
    floor.receiveShadow = true;
    floorMesh = floor;
    scene.add(floor);

    const entryMat = new THREE.MeshStandardMaterial({ color: 0x555c60, roughness: 0.78, metalness: 0.08 });
    const entryFloor = new THREE.Mesh(new THREE.PlaneGeometry(34, 12), entryMat);
    entryFloor.rotation.x = -Math.PI / 2;
    entryFloor.position.z = 35;
    entryFloor.receiveShadow = true;
    scene.add(entryFloor);

    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x2b333b, roughness: 0.87, metalness: 0.05, side: THREE.DoubleSide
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
      color: 0x282f36, roughness: 0.73, metalness: 0.22, side: THREE.DoubleSide
    });
    for (const sx of [-1, 1]) {
      const seg = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 8), frontMat);
      seg.position.set(sx * 10.8, 4, 26);
      scene.add(seg);
    }
    const header = new THREE.Mesh(new THREE.BoxGeometry(13.2, 0.8, 0.5), frontMat);
    header.position.set(0, 7.6, 26);
    scene.add(header);
    const mouth = new THREE.Mesh(new THREE.PlaneGeometry(13.2, 0.06),
      new THREE.MeshBasicMaterial({ color: 0x707c81, side: THREE.DoubleSide }));
    mouth.position.set(0, 0.03, 26);
    scene.add(mouth);

    // Decke + Lichtleisten
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(30, 62),
      new THREE.MeshStandardMaterial({ color: 0x202831, roughness: 0.94 }));
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(0, 8, -2);
    scene.add(ceil);
    const barMat = new THREE.MeshBasicMaterial({ color: 0xe1eafa, fog: true });
    const barHousingMat = new THREE.MeshStandardMaterial({ color: 0x1a252b, roughness: 0.5, metalness: 0.7 });
    for (let z = -28; z <= 24; z += 4) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.035, 0.22), barMat.clone());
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
      color: 0x809daa, transparent: true, opacity: 0.18, roughness: 0.13, metalness: 0.24,
      depthWrite: false, side: THREE.DoubleSide
    });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x626c72, roughness: 0.4, metalness: 0.66 });
    for (const sx of [-1, 1]) {
      const d = new THREE.Group();
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 7.2), glassMat);
      pane.position.set(sx * 3.2, 3.6, 0);
      d.add(pane);
      for (const x of [sx * 0.075, sx * 6.4]) {
        const stile = new THREE.Mesh(new THREE.BoxGeometry(0.15, 7.2, 0.17), frameMat);
        stile.position.set(x, 3.6, 0);
        d.add(stile);
      }
      for (const y of [0.13, 7.12]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.22, 0.2), frameMat);
        rail.position.set(sx * 3.2, y, 0);
        d.add(rail);
      }
      const band = new THREE.Mesh(new THREE.PlaneGeometry(6.1, 0.13),
        new THREE.MeshBasicMaterial({ color: 0xc5ced0, transparent: true, opacity: 0.32,
          side: THREE.DoubleSide, depthWrite: false }));
      band.position.set(sx * 3.2, 2.5, 0.012);
      d.add(band);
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
  const rackBase = new THREE.Color(0x171f28);
  const ledBase = new THREE.Color(0x559f87);
  function buildRacks() {
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x242c33, roughness: 0.44, metalness: 0.53 });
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
        color: 0x171f28, roughness: 0.46, metalness: 0.48,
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
      // Folded side panels leave the front mounting rails and service bays exposed.
      for (const z of [-0.78, 0.78]) {
        const skin = new THREE.Mesh(new THREE.BoxGeometry(1.88, 3.7, 0.072), shellMat);
        skin.position.set(0, 2.02, z);
        g.add(skin);
        const seam = new THREE.Mesh(new THREE.BoxGeometry(0.012, 3.56, 0.018), frameMat);
        seam.position.set(-faceX * 0.69, 2.02, z * 1.054);
        g.add(seam);
      }

      const lm = ledMat.clone();
      ledMats.push(lm);
      const status = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.038, 0.17), lm);
      status.position.set(faceX * 1.056, 3.78, 0.54);
      g.add(status);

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

    // Rack units share four face maps. Device cases and status LEDs are separate batches.
    const m = new THREE.Matrix4();
    const mount = new THREE.Object3D();
    const faceSets = Array.from({ length: 4 }, (_, type) => new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1.24, 1),
      new THREE.MeshStandardMaterial({ map: HALL_SURFACES.serverFace(type), roughness: 0.52, metalness: 0.32 }),
      200
    ));
    const faceCounts = [0, 0, 0, 0];
    const cases = new THREE.InstancedMesh(new THREE.BoxGeometry(0.92, 1, 1.24),
      new THREE.MeshStandardMaterial({ color: 0x1c2329, roughness: 0.62, metalness: 0.32 }), 200);
    blades = new THREE.InstancedMesh(new THREE.BoxGeometry(0.012, 0.024, 0.024),
      new THREE.MeshBasicMaterial({ color: 0xffffff }), 200);
    bladeColors = new Float32Array(200 * 3);
    for (let i = 0; i < RACK_POS.length; i++) {
      const p = RACK_POS[i];
      const face = p.x < 0 ? 1 : -1;
      for (let slot = 0; slot < 20; slot++) {
        const b = i * 20 + slot;
        const type = (slot + i) % 9 === 0 ? 2 : (slot + i * 2) % 11 === 0 ? 3 : slot % 3 === 0 ? 1 : 0;
        const y = 0.43 + slot * 0.157;
        const h = type === 3 ? 0.147 : type === 2 ? 0.104 : 0.133;
        const dz = face * 0.55;
        m.makeScale(1, h, 1).setPosition(p.x + face * 0.47, y, p.z);
        cases.setMatrixAt(b, m);
        mount.position.set(p.x + face * 0.934, y, p.z);
        mount.rotation.y = face * Math.PI / 2;
        mount.scale.y = h;
        mount.updateMatrix();
        faceSets[type].setMatrixAt(faceCounts[type]++, mount.matrix);

        m.makeTranslation(p.x + face * 0.943, y - h * 0.2, p.z - dz);
        blades.setMatrixAt(b, m);
        const c = slot % 7 === 0 ? [0.72, 0.35, 0.04] : [0.08, 0.53, 0.26];
        bladeColors.set(c, b * 3);
        blades.setColorAt(b, new THREE.Color(...c));
      }
    }
    faceSets.forEach((mesh, type) => {
      mesh.count = faceCounts[type];
      mesh.instanceMatrix.needsUpdate = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
    });
    cases.instanceMatrix.needsUpdate = true;
    blades.instanceMatrix.needsUpdate = true;
    blades.instanceColor.needsUpdate = true;
    scene.add(cases, blades);

    // 80 Aktuatoren als Instanz (8 je Rack, an der Gangseite)
    actuators = new THREE.InstancedMesh(new THREE.SphereGeometry(0.034, 8, 6),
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
  let smoke, smokeLife, smokeVel, embers, emberVel, emberLife, flames, flameUniforms, shock, shockT;
  function buildFireFx() {
    const ns = 180;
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
      uniforms: { uMap: { value: softSprite(true) }, uFill: { value: 0 }, uTime: { value: 0 } },
      transparent: true, depthWrite: false, blending: THREE.NormalBlending,
      vertexShader: `
        attribute float aSize; attribute float aAlpha;
        uniform float uFill;
        varying float vA;
        void main(){
          vec4 mv = modelViewMatrix*vec4(position,1.0);
          vA = aAlpha*(0.55+uFill*0.45);
          gl_PointSize = clamp(aSize*(160.0/max(-mv.z,1.1)), 1.0, 240.0);
          gl_Position = projectionMatrix*mv;
        }`,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform float uTime;
        varying float vA;
        void main(){
          vec2 p = gl_PointCoord;
          vec2 drift = 0.08 * vec2(sin(p.y * 15.0 + uTime), cos(p.x * 12.0 - uTime));
          float density = texture2D(uMap, p + drift).a * sqrt(texture2D(uMap, p).a);
          float curls = 0.75 + 0.25 * cos(p.x * 13.0 + sin(p.y * 12.0 - uTime) * 2.0);
          gl_FragColor = vec4(mix(vec3(.014,.016,.019), vec3(.093,.063,.044), p.y),
            density * vA * curls);
        }`
    }));
    smoke.frustumCulled = false;
    smoke.renderOrder = 2;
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

    buildFlames();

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

  function buildFlames() {
    flameUniforms = { uTime: { value: 0 }, uLevel: { value: 0 } };
    const base = new THREE.ShaderMaterial({
      uniforms: { ...flameUniforms, uSeed: { value: 0 } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        uniform float uTime, uLevel, uSeed;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 s = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1,0)), s.x),
            mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), s.x), s.y);
        }
        void main() {
          float y = vUv.y;
          vec2 p = vec2(vUv.x * 5.0 + uSeed, y * 4.1 - uTime * 2.9);
          float eddies = noise(p) * .58 + noise(p * 2.1) * .28 + noise(p * 4.3) * .14;
          float filaments = noise(vec2(p.x * 3.8, p.y * 1.24)
            + vec2(noise(p * 1.7) * 2.3, 0.0));
          float bend = (noise(vec2(uTime * 1.7 + uSeed, y * 4.7)) - .5) * y * .68;
          float edge = abs(vUv.x - .5 + bend);
          float taper = .46 - y * .36;
          float body = (taper - edge) * 1.42 + (eddies - .49) * (.83 + y * .87);
          body -= smoothstep(.54, 1.0, y) * .49;
          float border = smoothstep(0.0, .15, vUv.x) * (1.0 - smoothstep(.85, 1.0, vUv.x));
          float openings = smoothstep(.14, .72, filaments + body * .42);
          float alpha = smoothstep(-.05, .18, body) * smoothstep(0.0, .15, y)
            * border * uLevel * (.42 + .58 * openings);
          float core = smoothstep(.15, .57, body + .21 * (filaments - .5)) * (1.0 - smoothstep(.25, .86, y));
          vec3 hot = mix(vec3(.67,.028,.003), vec3(1.0,.24,.014), smoothstep(.02,.30,body));
          hot = mix(hot, vec3(1.0,.83,.35), core);
          gl_FragColor = vec4(hot, alpha * .88);
          #include <encodings_fragment>
        }
      `
    });
    const geo = new THREE.PlaneGeometry(1, 1);
    flames = new THREE.Group();
    const tongues = [
      [-1.12, 0.7, -0.35, 0.90, 2.40, -1.71],
      [-1.26, 1.0, 0.24, 1.08, 2.96, -1.4],
      [-1.02, 1.7, 0.5, 0.78, 2.12, -1.95],
      [-1.14, 0.5, 0.59, 0.65, 2.06, -1.03],
      [-1.27, 1.9, -0.17, 0.76, 2.48, -1.12]
    ];
    tongues.forEach(([x, y, z, width, height, angle], i) => {
      const mat = i === 0 ? base : base.clone();
      Object.assign(mat.uniforms, flameUniforms);
      mat.uniforms.uSeed.value = i * 7.4;
      const flame = new THREE.Mesh(geo, mat);
      flame.position.set(x, y, z);
      flame.rotation.y = angle;
      flame.userData.height = height;
      flame.userData.base = y;
      flame.scale.set(width, height, 1);
      flames.add(flame);
    });
    flames.position.copy(FIRE_AT);
    flames.visible = false;
    scene.add(flames);
  }

  function resetSmoke(i, sp, vel, life, anywhere) {
    const j = i * 3;
    const spread = anywhere ? 1.5 : 0.78;
    sp[j] = FIRE_AT.x - 1.04 + (Math.random() - 0.5) * spread;
    sp[j + 1] = 2.38 + Math.random() * (anywhere ? 3.6 : 0.94);
    sp[j + 2] = FIRE_AT.z + (Math.random() - 0.5) * spread;
    vel[j] = -0.07 - Math.random() * 0.35;
    vel[j + 1] = 0.61 + Math.random() * 1.15;
    vel[j + 2] = (Math.random() - 0.5) * 0.25;
    life[i] = Math.random();
    if (!smoke) return;
    const s = smoke.geometry.attributes.aSize, a = smoke.geometry.attributes.aAlpha;
    if (s) s.array[i] = 1.2 + Math.random() * 2.6;
    if (a) a.array[i] = anywhere ? Math.random() * 0.18 : 0;
  }

  function resetEmber(i, ep, vel, life) {
    const j = i * 3;
    ep[j] = FIRE_AT.x - 1.08 + (Math.random() - 0.5) * 0.61;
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
    const fabric = new THREE.MeshStandardMaterial({ color: 0x252d35, roughness: 0.95 });
    const shoes = new THREE.MeshStandardMaterial({ color: 0x171a20, roughness: 0.87 });
    const skin = new THREE.MeshStandardMaterial({ color: 0x78513e, roughness: 0.82 });
    const torsoGeo = new THREE.CylinderGeometry(0.2, 0.16, 0.39, 12);
    const limbGeo = new THREE.CylinderGeometry(1, 0.78, 1, 8);
    const ovalGeo = new THREE.SphereGeometry(1, 12, 8);
    const shoeGeo = new THREE.BoxGeometry(0.11, 0.08, 0.23);
    const spots = [[-3.4, -6], [-1.8, 4], [2.4, -10], [3.0, 6], [-2.6, 12], [1.2, -1]];
    for (const [x, z] of spots) {
      const g = new THREE.Group();
      const vest = new THREE.MeshStandardMaterial({
        color: 0xac8f38, roughness: 0.8, emissiveIntensity: 0.08
      });
      const torso = new THREE.Mesh(torsoGeo, vest);
      torso.position.y = 1.22;
      torso.scale.z = 0.61;
      const helmet = new THREE.Mesh(ovalGeo, vest);
      helmet.position.y = 1.64;
      helmet.scale.set(0.13, 0.071, 0.135);
      const brim = new THREE.Mesh(ovalGeo, vest);
      brim.position.set(0, 1.605, 0.021);
      brim.scale.set(0.145, 0.017, 0.159);
      const head = new THREE.Mesh(ovalGeo, skin);
      head.position.y = 1.53;
      head.scale.set(0.089, 0.108, 0.087);
      g.add(torso, head, helmet, brim);

      const arms = [], legs = [];
      for (const side of [-1, 1]) {
        const arm = new THREE.Group();
        arm.position.set(side * 0.195, 1.35, 0);
        arm.rotation.z = side * 0.09;
        const sleeve = new THREE.Mesh(limbGeo, fabric);
        sleeve.position.y = -0.21;
        sleeve.scale.set(0.061, 0.43, 0.066);
        const hand = new THREE.Mesh(ovalGeo, skin);
        hand.position.y = -0.445;
        hand.scale.set(0.041, 0.065, 0.043);
        arm.add(sleeve, hand);
        arms.push(arm);

        const leg = new THREE.Group();
        leg.position.set(side * 0.085, 1.02, 0);
        const trousers = new THREE.Mesh(limbGeo, fabric);
        trousers.position.y = -0.48;
        trousers.scale.set(0.076, 0.96, 0.082);
        const boot = new THREE.Mesh(shoeGeo, shoes);
        boot.position.set(0, -0.976, 0.048);
        leg.add(trousers, boot);
        legs.push(leg);
        g.add(arm, leg);
      }
      g.position.set(x, 0, z);
      g.userData = { home: new THREE.Vector3(x, 0, z), phase: Math.random() * TAU,
        trapped: false, vest, arms, legs };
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
      composer = new THREE.EffectComposer(renderer);
      composer.addPass(new THREE.RenderPass(scene, camera));
      bloomPass = new THREE.UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.16, 0.32, 0.83);
      composer.addPass(bloomPass);
      if (THREE.GammaCorrectionShader) {
        gammaPass = new THREE.ShaderPass(THREE.GammaCorrectionShader);
        composer.addPass(gammaPass);
      }
      if (THREE.FXAAShader) {
        fxaaPass = new THREE.ShaderPass(THREE.FXAAShader);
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
    const scale = Math.max(0.65, r) * (quality === 0 ? 0.78 : quality === 1 ? 0.92 : 1);
    renderer.setPixelRatio(scale);
    if (composer) composer.setPixelRatio(scale);
    if (fxaaPass) fxaaPass.material.uniforms.resolution.value.set(
      1 / Math.max(1, innerWidth * scale), 1 / Math.max(1, innerHeight * scale)
    );
  }

  function setQuality(q) {
    quality = q;
    applyPixelRatio();
    if (bloomPass) bloomPass.enabled = q >= 1;
    if (fxaaPass) fxaaPass.enabled = q >= 1;
    if (dust) dust.visible = q >= 1;
    renderer.shadowMap.enabled = q >= 1;
    if (q >= 1) renderer.shadowMap.needsUpdate = true;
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
    fireLight.intensity = fl * (10.5 + Math.sin(t * 9.3) * 2.3 + Math.sin(t * 21.7) * 1.4);
    fireLight.color.setRGB(1.0, 0.30 + (1 - fl) * 0.24, 0.09);
    fireLight.position.set(
      FIRE_AT.x - 1.2 + Math.sin(t * 1.7) * 0.2,
      1.4 + fl * 1.8,
      FIRE_AT.z + Math.cos(t * 1.3) * 0.2
    );
    const isActiveFire = state.firePhase !== 'suppressed' && state.firePhase !== 'burnt';
    const flameLevel = isActiveFire ? THREE.MathUtils.smoothstep(fl, 0.09, 0.8) : 0;
    flameUniforms.uTime.value = t;
    flameUniforms.uLevel.value += (flameLevel - flameUniforms.uLevel.value) * Math.min(1, dt * 5);
    const flameHeight = 0.26 + 0.86 * flameUniforms.uLevel.value;
    flames.visible = flameUniforms.uLevel.value > 0.008;
    for (const flame of flames.children) {
      flame.scale.y = flame.userData.height * flameHeight;
      flame.position.y = flame.userData.base + flame.scale.y * 0.5;
    }
    // ── Regie: ein Abschnitt ist wichtig, der Rest wird unwichtig ──
    const fa = state.focusAmt;
    const wOf = (x, z) => {
      const d = Math.hypot(x - state.focusX, z - state.focusZ);
      return 1 - fa * Math.max(0, Math.min(1, (d - 2.4) / state.focusR));
    };
    for (let i = 0; i < 10; i++) {
      const p = RACK_POS[i], w = wOf(p.x, p.z);
      state.focusW[i] = w;
      rackMats[i].color.copy(rackBase).multiplyScalar(0.64 + 0.36 * w);
      ledMats[i].color.copy(ledBase).multiplyScalar(0.14 + 0.86 * w);
    }
    if (blades && blades.instanceColor && t - lastBladeDim > 0.22) {
      lastBladeDim = t;
      for (let i = 0; i < 200; i++) {
        const activity = Math.sin(t * (3 + i % 4) + i * 1.91) > 0.72 ? 0.22 : 1;
        const k = (0.2 + 0.8 * state.focusW[(i / 20) | 0]) * activity;
        tmpCol.setRGB(bladeColors[i * 3] * k, bladeColors[i * 3 + 1] * k, bladeColors[i * 3 + 2] * k);
        blades.setColorAt(i, tmpCol);
      }
      blades.instanceColor.needsUpdate = true;
    }
    if (hemiLight) {
      hemiLight.intensity = 0.53 * (1 - fa * 0.23);
      keyLight.intensity = 1.05 * (1 - fa * 0.36);
      fillLight.intensity = 0.43 * (1 - fa * 0.38);
      focusSpot.intensity = fa * 2.0;
      focusSpot.position.set(state.focusX * 0.55, 7.2, state.focusZ + 1.4);
      focusTarget.position.set(state.focusX, 1.9, state.focusZ);
    }
    scene.fog.density = 0.012 + fa * 0.004 + state.smokeFill * 0.009;

    const rm = rackMats[FIRE_RACK];
    const heatC = state.firePhase === 'burnt' ? 0x120a08 : 0xff4a1c;
    rm.emissive.setHex(heatC);
    rm.emissiveIntensity = state.firePhase === 'burnt' ? fl * 0.015 : fl * 0.075;
    for (let i = 0; i < 10; i++) {
      const d = Math.abs(i - FIRE_RACK);
      state.heat[i] = Math.max(0, fl * (d === 0 ? 1 : 0.42 / d));
    }

    // Rauch
    smoke.visible = fl > 0.015;
    if (smoke.visible) {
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
        sa[i] = Math.sin(life * Math.PI) * rate * 0.71;
        ss[i] = 0.55 + life * 5.8;
      }
      smoke.geometry.attributes.position.needsUpdate = true;
      smoke.geometry.attributes.aAlpha.needsUpdate = true;
      smoke.geometry.attributes.aSize.needsUpdate = true;
      smoke.material.uniforms.uFill.value = rate;
      smoke.material.uniforms.uTime.value = t;
    }

    // Funken
    embers.visible = flameUniforms.uLevel.value > 0.05;
    if (embers.visible) {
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
      b.material.color.setRGB(0.85 * dim, 0.94 * dim, dim);
    }
    for (const p of stripLights) p.intensity = 1.26 * (1 - state.fireLevel * 0.45) * (0.52 + 0.48 * wOf(0, p.position.z));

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
          tmpV.copy(u.home);
          tmpV.x += Math.sin(t * 9 + u.phase) * 0.05;
        } else if (evacOn > 0.5) {
          tmpV.set(u.home.x * 0.2, 0, 24);
        } else {
          tmpV.set(u.home.x + Math.sin(t * 0.35 + u.phase) * 0.7, 0,
            u.home.z + Math.cos(t * 0.28 + u.phase) * 0.9);
        }
        const dx = tmpV.x - p.position.x, dz = tmpV.z - p.position.z;
        const remaining = Math.hypot(dx, dz);
        const speed = remaining * 0.55;
        const distance = Math.min(remaining, dt * (evacOn > 0.5 ? 1.9 : 0.7));
        if (remaining > 0.01) p.position.lerp(tmpV, distance / remaining);
        if (speed > 0.07 && !u.trapped) p.rotation.y = Math.atan2(dx, dz);
        const stride = Math.sin(t * (evacOn > 0.5 ? 10 : 4) + u.phase)
          * (u.trapped ? 0 : Math.min(speed, evacOn > 0.5 ? 0.40 : 0.14));
        for (let i = 0; i < 2; i++) {
          u.legs[i].rotation.x = stride * (i === 0 ? 1 : -1);
          u.arms[i].rotation.x = -u.legs[i].rotation.x * 0.72;
        }
        u.vest.emissive.setHex(u.trapped ? 0xff5930 : 0x000000);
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
    if (composer) composer.setSize(innerWidth, innerHeight);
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
