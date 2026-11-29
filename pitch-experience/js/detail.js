/* ═══════════════════════════════════════════════════════════════
   THE GUARD — Detailstufe: baut die Halle aus einer Kulisse in
   einen echten Datenraum. Läuft NACH world.js und fügt nur hinzu:
   Kabeltrassen + Abgriffe, Traversen, Sprinkler, Melder, Wandrippen,
   Sockel, Griffe, Typenschilder, Lochblenden, Bodenplaketten,
   Sicherheitstechnik, Werkzeugwagen.
   Kein Laden von Dateien: alle Texturen entstehen im Canvas.
   ═══════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';
  var THREE = global.THREE;
  if (!THREE) return;

  /* ── kleine Helfer ─────────────────────────────────────────── */
  function cv(w, h) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    return { c: c, x: c.getContext('2d') };
  }
  function tex(c, srgb) {
    var t = new THREE.CanvasTexture(c);
    if (srgb) t.encoding = THREE.sRGBEncoding;
    return t;
  }
  function inst(geo, mat, n, parent) {
    var im = new THREE.InstancedMesh(geo, mat, n);
    im.userData.idx = 0;
    parent.add(im);
    return im;
  }
  function put(im, p, rot, s) {
    var m = new THREE.Matrix4();
    var q = new THREE.Quaternion();
    if (rot) q.setFromEuler(new THREE.Euler(rot.x || 0, rot.y || 0, rot.z || 0));
    var sc = s || new THREE.Vector3(1, 1, 1);
    m.compose(new THREE.Vector3(p.x, p.y, p.z), q, sc);
    im.setMatrixAt(im.userData.idx++, m);
  }
  function seal(im) {
    if (im.userData.idx < im.count) im.count = im.userData.idx;
    im.instanceMatrix.needsUpdate = true;
  }
  function tube(pts, r, seg) {
    var curve = new THREE.CatmullRomCurve3(pts.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); }));
    return new THREE.Mesh(new THREE.TubeGeometry(curve, seg || 34, r, 7, false));
  }

  /* ── Texturen ──────────────────────────────────────────────── */
  function perfTex() {
    var g = cv(128, 128);
    g.x.fillStyle = '#ffffff'; g.x.fillRect(0, 0, 128, 128);
    g.x.fillStyle = '#000000';
    for (var y = 8; y < 128; y += 16) {
      for (var x = 8; x < 128; x += 16) {
        g.x.beginPath(); g.x.arc(x + ((y / 16) % 2) * 8, y, 4.6, 0, 6.2832); g.x.fill();
      }
    }
    var t = tex(g.c, false);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }
  function hazardTex() {
    var g = cv(64, 64);
    g.x.fillStyle = '#101418'; g.x.fillRect(0, 0, 64, 64);
    g.x.strokeStyle = '#b06a12'; g.x.lineWidth = 11;
    for (var i = -64; i < 128; i += 26) {
      g.x.beginPath(); g.x.moveTo(i, 0); g.x.lineTo(i + 64, 64); g.x.stroke();
    }
    var t = tex(g.c, true);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(6, 1);
    return t;
  }
  function plateTex(id, sub) {
    var g = cv(256, 80);
    g.x.fillStyle = '#131c22'; g.x.fillRect(0, 0, 256, 80);
    g.x.fillStyle = '#0b1116'; g.x.fillRect(0, 0, 256, 6);
    g.x.fillStyle = '#d9e6e8';
    g.x.font = '600 40px "IBM Plex Mono", monospace';
    g.x.fillText(id, 16, 52);
    g.x.fillStyle = '#6d8288';
    g.x.font = '400 20px "IBM Plex Mono", monospace';
    g.x.fillText(sub, 116, 52);
    g.x.fillStyle = '#00d2b0'; g.x.fillRect(236, 16, 8, 8);
    return tex(g.c, true);
  }
  function signTex(text, fg, bg) {
    var g = cv(256, 96);
    g.x.fillStyle = bg; g.x.fillRect(0, 0, 256, 96);
    g.x.strokeStyle = fg; g.x.lineWidth = 5; g.x.strokeRect(7, 7, 242, 82);
    g.x.fillStyle = fg;
    g.x.font = '700 40px "IBM Plex Mono", monospace';
    g.x.textAlign = 'center';
    g.x.fillText(text, 128, 60);
    return tex(g.c, true);
  }

  /* ── Baumaterial ───────────────────────────────────────────── */
  var M = {};
  function buildMats() {
    M.steel = new THREE.MeshStandardMaterial({ color: 0x2b343a, roughness: 0.52, metalness: 0.55 });
    M.galv = new THREE.MeshStandardMaterial({ color: 0x424e57, roughness: 0.42, metalness: 0.85 });
    M.dark = new THREE.MeshStandardMaterial({ color: 0x12171b, roughness: 0.85, metalness: 0.2 });
    M.rubber = new THREE.MeshStandardMaterial({ color: 0x0e1114, roughness: 0.95, metalness: 0.05 });
    M.black = new THREE.MeshStandardMaterial({ color: 0x0b0f12, roughness: 0.7, metalness: 0.3 });
    M.amber = new THREE.MeshStandardMaterial({ color: 0x8a4f10, roughness: 0.6, metalness: 0.2 });
    M.red = new THREE.MeshStandardMaterial({ color: 0x8c2016, roughness: 0.55, metalness: 0.25 });
    M.wall = new THREE.MeshStandardMaterial({ color: 0x323c45, roughness: 0.8, metalness: 0.13 });
    M.hazard = new THREE.MeshStandardMaterial({ map: hazardTex(), roughness: 0.8, metalness: 0.1 });
    M.perf = new THREE.MeshStandardMaterial({
      color: 0x18242c, roughness: 0.45, metalness: 0.65,
      alphaMap: perfTex(), alphaTest: 0.52, side: THREE.DoubleSide
    });
    M.glowT = new THREE.MeshBasicMaterial({ color: 0x529e7b });
    M.glowA = new THREE.MeshBasicMaterial({ color: 0x8a5a12 });
  }

  /* ── 1. Kabeltrassen über den Reihen + Abgriffe nach unten ── */
  function cableTrays(scene) {
    var trayGeoSide = new THREE.BoxGeometry(0.05, 0.22, 54);
    var trayGeoBot = new THREE.BoxGeometry(0.34, 0.04, 54);
    for (var k = 0; k < 2; k++) {
      var x = k === 0 ? -5.2 : 5.2;
      for (var s = -1; s <= 1; s += 2) {
        var side = new THREE.Mesh(trayGeoSide, M.galv);
        side.position.set(x + s * 0.36, 6.2, -3);
        scene.add(side);
      }
      var bot = new THREE.Mesh(trayGeoBot, M.galv);
      bot.position.set(x, 6.1, -3);
      bot.castShadow = true;
      scene.add(bot);
      // Querstege der Leitertrasse
      var rung = inst(new THREE.BoxGeometry(0.7, 0.03, 0.05), M.galv, 54, scene);
      for (var z = -29; z <= 24; z += 1) put(rung, { x: x, y: 6.13, z: z });
      seal(rung);
      // drei Kabelbündel in der Trasse
      for (var b = 0; b < 3; b++) {
        var pts = [];
        for (var i = 0; i <= 9; i++) {
          var zz = -30 + i * 6;
          pts.push([x - 0.22 + b * 0.22, 6.2 + 0.05 * Math.sin(i * 1.7 + b) + 0.02 * b, zz]);
        }
        var t = tube(pts, 0.055 - b * 0.006, 44);
        t.material = b === 2 ? M.rubber : M.black;
        scene.add(t);
      }
    }
    // Abgriffe: von der Trasse rückseitig in die Rack-Oberkante
    var drops = [];
    for (var r = 0; r < 10; r++) {
      var p = WORLD.rackPos(r);
      var back = p.x < 0 ? -0.85 : 0.85;
      drops.push([
        [p.x + back, 6.05, p.z - 1.15],
        [p.x + back, 5.2, p.z - 0.75],
        [p.x + back, 4.35, p.z - 0.2],
        [p.x + back * 0.7, 4.06, p.z]
      ]);
      drops.push([
        [p.x + back, 6.05, p.z + 0.95],
        [p.x + back, 5.3, p.z + 0.55],
        [p.x + back, 4.4, p.z + 0.15],
        [p.x + back * 0.7, 4.06, p.z + 0.05]
      ]);
    }
    drops.forEach(function (pts) {
      var m = tube(pts, 0.062, 22);
      m.material = M.black;
      scene.add(m);
    });
    // Haltebügel an den Abgriffen
    var clamp = inst(new THREE.TorusGeometry(0.09, 0.016, 6, 12), M.galv, 20, scene);
    for (var c = 0; c < 10; c++) {
      var q = WORLD.rackPos(c);
      put(clamp, { x: q.x + (q.x < 0 ? -0.85 : 0.85), y: 5.2, z: q.z - 0.75 }, { x: Math.PI / 2 });
      put(clamp, { x: q.x + (q.x < 0 ? -0.85 : 0.85), y: 5.3, z: q.z + 0.55 }, { x: Math.PI / 2 });
    }
    seal(clamp);
  }

  /* ── 2. Decke: Traverse, Sprinkler, Melder ─────────────────── */
  function ceilingKit(scene) {
    const duct = inst(new THREE.BoxGeometry(1.72, .47, 55.5), M.steel, 2, scene);
    const joints = inst(new THREE.BoxGeometry(1.78, .51, .058), M.galv, 32, scene);
    const pipe = inst(new THREE.CylinderGeometry(.079, .079, 55.5, 12), M.red, 2, scene);
    const brackets = inst(new THREE.CylinderGeometry(.106, .106, .08, 10), M.galv, 32, scene);
    for (const side of [-1, 1]) {
      put(duct, { x: side * 10.35, y: 7.09, z: -3 });
      put(pipe, { x: side * 4.02, y: 7.44, z: -3 }, { x: Math.PI / 2 });
      for (let z = -29; z <= 24; z += 4) {
        put(joints, { x: side * 10.35, y: 7.09, z });
        put(brackets, { x: side * 4.02, y: 7.44, z }, { x: Math.PI / 2 });
      }
    }
    [duct, joints, pipe, brackets].forEach(seal);
    var beamX = new THREE.BoxGeometry(28, 0.3, 0.16);
    var beamZ = new THREE.BoxGeometry(0.16, 0.3, 62);
    for (var i = 0; i < 3; i++) {
      var z = -24 + i * 12;
      var bx = new THREE.Mesh(beamX, M.galv);
      bx.position.set(0, 7.35, z);
      scene.add(bx);
    }
    for (var s = -1; s <= 1; s += 2) {
      var bz = new THREE.Mesh(beamZ, M.galv);
      bz.position.set(s * 9.4, 7.35, -2);
      scene.add(bz);
    }
    // Diagonalstreben der Traverse
    var strut = inst(new THREE.BoxGeometry(0.07, 0.07, 3.6), M.galv, 96, scene);
    for (var j = 0; j < 3; j++) {
      var zz = -24 + j * 12;
      for (var n = -13; n <= 13; n += 2) {
        put(strut, { x: n, y: 7.35, z: zz }, { z: 0.62, y: 0 });
        put(strut, { x: n + 1, y: 7.35, z: zz }, { z: -0.62, y: 0 });
      }
    }
    seal(strut);

    // Sprinkler: Steigrohr + Scheibe, Raster über Halle
    var stem = inst(new THREE.CylinderGeometry(0.028, 0.028, 0.26, 8), M.galv, 72, scene);
    var disc = inst(new THREE.CylinderGeometry(0.09, 0.07, 0.03, 12), M.galv, 72, scene);
    for (var zc = -30; zc <= 22; zc += 4) {
      for (var xc = -8; xc <= 8; xc += 8) {
        put(stem, { x: xc, y: 7.72, z: zc });
        put(disc, { x: xc, y: 7.57, z: zc });
      }
    }
    seal(stem); seal(disc);

    // Rauchmelder an der Decke
    var det = inst(new THREE.CylinderGeometry(0.16, 0.18, 0.07, 14), M.steel, 36, scene);
    var ledD = inst(new THREE.CylinderGeometry(0.022, 0.022, 0.02, 8), M.glowT, 36, scene);
    for (var z2 = -28; z2 <= 20; z2 += 6) {
      for (var x2 = -4; x2 <= 4; x2 += 4) {
        put(det, { x: x2, y: 7.94, z: z2 });
        put(ledD, { x: x2 + 0.1, y: 7.89, z: z2 });
      }
    }
    seal(det); seal(ledD);

    // Leuchtengehäuse: Kasten + Diffusor über dem Gang
    var hous = inst(new THREE.BoxGeometry(1.5, 0.14, 0.5), M.steel, 42, scene);
    var dif = inst(new THREE.BoxGeometry(1.36, 0.03, 0.36),
      new THREE.MeshBasicMaterial({ color: 0xcddceb }), 42, scene);
    for (var z3 = -28; z3 <= 20; z3 += 4) {
      for (var x3 = -8; x3 <= 8; x3 += 8) {
        put(hous, { x: x3, y: 7.5, z: z3 });
        put(dif, { x: x3, y: 7.42, z: z3 });
      }
    }
    seal(hous); seal(dif);
  }

  /* ── 3. Wände: Rippen, Sockel, Schilder, Sicherheitstechnik ── */
  function walls(scene, W) {
    var rib = inst(new THREE.BoxGeometry(0.18, 7.6, 0.34), M.wall, 64, scene);
    for (var z = -32; z <= 25; z += 2) {
      put(rib, { x: -13.9, y: 3.8, z: z });
      put(rib, { x: 13.9, y: 3.8, z: z });
    }
    seal(rib);
    // Sockelleiste
    for (var s = -1; s <= 1; s += 2) {
      var sk = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 62), M.dark);
      sk.position.set(s * 13.9, 0.08, -2);
      scene.add(sk);
    }
    // Hallenmund: Pfosten + Sturz
    for (var d = -1; d <= 1; d += 2) {
      var jamb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 8, 0.5), M.steel);
      jamb.position.set(d * 6.7, 4, 26);
      jamb.castShadow = true;
      scene.add(jamb);
    }
    var lint = new THREE.Mesh(new THREE.BoxGeometry(14.0, 0.44, 0.56), M.steel);
    lint.position.set(0, 7.9, 26);
    scene.add(lint);

    // NOTAUSGANG-Schild über dem Ausgang
    var exMat = new THREE.MeshBasicMaterial({ map: signTex('EXIT', '#edf5e9', '#1b644c') });
    var ex = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.98), exMat);
    ex.position.set(0, 6.9, 25.7);
    ex.rotation.y = Math.PI;
    scene.add(ex);
    // Hinweisschild an der Seitenwand
    var infoMat = new THREE.MeshBasicMaterial({ map: signTex('ROW A  ·  ROW B', '#7fd8c8', '#071214') });
    var info = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.2), infoMat);
    info.position.set(-13.83, 4.2, 12);
    info.rotation.y = Math.PI / 2;
    scene.add(info);

    // Feuerlöscher + Handdruckmelder an der rechten Wand
    var body = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.58, 16), M.red);
    body.position.set(13.62, 1.05, 19);
    body.castShadow = true;
    scene.add(body);
    var topv = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.16, 10), M.black);
    topv.position.set(13.62, 1.42, 19);
    scene.add(topv);
    var hose = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.024, 8, 18, 3.1), M.rubber);
    hose.position.set(13.5, 1.28, 19);
    hose.rotation.set(0, Math.PI / 2, 0.4);
    scene.add(hose);
    var bracket = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 0.3), M.steel);
    bracket.position.set(13.7, 1.0, 19);
    scene.add(bracket);
    var hdm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.28, 0.28), M.red);
    hdm.position.set(13.83, 1.5, 15.5);
    scene.add(hdm);
    var hdmL = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.06, 0.06), M.glowA);
    hdmL.position.set(13.77, 1.5, 15.5);
    scene.add(hdmL);

    // Air handling units and their supply duct at the end of the cold aisle.
    const airCase = new THREE.BoxGeometry(3.25, 4.25, 0.58);
    const airGrille = new THREE.PlaneGeometry(2.68, 2.12);
    const airGrilleMat = new THREE.MeshStandardMaterial({
      map: HALL_SURFACES.grille(), color: 0x9fa9b1, metalness: 0.58, roughness: 0.52
    });
    for (const x of [-6.9, -3.45, 3.45, 6.9]) {
      const unit = new THREE.Mesh(airCase, M.wall);
      unit.position.set(x, 2.15, -32.45);
      scene.add(unit);
      const grille = new THREE.Mesh(airGrille, airGrilleMat);
      grille.position.set(x, 2.58, -32.15);
      scene.add(grille);
    }
    const duct = new THREE.Mesh(new THREE.BoxGeometry(18, 0.76, 1.02), M.galv);
    duct.position.set(0, 5.3, -32.32);
    scene.add(duct);

    // Schaltschrank am Hallenende (Controller-Seite)
    var cab = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.2, 0.6), M.steel);
    cab.position.set(-9.6, 1.1, -31.4);
    cab.castShadow = true;
    scene.add(cab);
    var cabDoor = new THREE.Mesh(new THREE.BoxGeometry(1.62, 2.0, 0.05), M.perf);
    cabDoor.position.set(-9.6, 1.1, -31.08);
    scene.add(cabDoor);
    var cabScr = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.5), new THREE.MeshBasicMaterial({
      map: signTex('GUARD CORE', '#00d2b0', '#03100f')
    }));
    cabScr.position.set(-9.6, 2.5, -31.06);
    scene.add(cabScr);
    for (var h = -1; h <= 1; h += 2) {
      var foot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.7), M.black);
      foot.position.set(-9.6 + h * 0.7, 0.06, -31.4);
      scene.add(foot);
    }
  }

  /* ── 4. Rack-Ausbau: Sockel, Griffe, Schilder, Blenden ─────── */
  function rackTrim(scene, W) {
    const sideScrew = inst(new THREE.CylinderGeometry(.023, .023, .013, 8), M.galv, 80, scene);
    const rearVent = HALL_SURFACES.grille();
    const ventMat = new THREE.MeshStandardMaterial({
      map: rearVent, color: 0x313a42, roughness: .69, metalness: .42
    });
    const ventGeo = new THREE.PlaneGeometry(.55, .98);
    const hatchGeo = HALL_SURFACES.beveledBox(.67, 1.13, .025, .009);
    const lugGeo = HALL_SURFACES.beveledBox(.08, .20, .033, .012);
    const serviceLabel = new THREE.MeshBasicMaterial({ map: signTex('AIRFLOW', '#353d42', '#b5b9ac') });
    const labelGeo = new THREE.PlaneGeometry(.25, .087);
    const rail = inst(new THREE.BoxGeometry(0.085, 3.28, 0.095), M.galv, 20, scene);
    const bolt = inst(new THREE.CylinderGeometry(0.022, 0.022, 0.017, 8), M.dark, 400, scene);
    const contact = new THREE.MeshBasicMaterial({
      map: HALL_SURFACES.contactShadow(), transparent: true, depthWrite: false
    });
    const grating = new THREE.MeshStandardMaterial({
      map: HALL_SURFACES.grille(), roughness: 0.51, metalness: 0.52
    });
    const contactGeo = new THREE.PlaneGeometry(4.25, 3.45);
    const grateGeo = new THREE.PlaneGeometry(0.85, 0.855);
    for (let i = 0; i < W.racks.length; i++) {
      const rack = W.racks[i];
      const p = rack.position;
      const faceX = p.x < 0 ? 1 : -1;
      const id = (i < 5 ? 'A' : 'B') + (i % 5 + 1);

      for (const side of [-1, 1]) {
        const x = -faceX * .46;
        const hatch = new THREE.Mesh(hatchGeo, M.dark);
        hatch.position.set(x, .96, side * .822);
        rack.add(hatch);

        const grille = new THREE.Mesh(ventGeo, ventMat);
        grille.position.set(x, .96, side * .838);
        grille.rotation.y = side < 0 ? Math.PI : 0;
        rack.add(grille);

        const latch = new THREE.Mesh(lugGeo, M.steel);
        latch.position.set(-faceX * .74, 2.23, side * .831);
        rack.add(latch);

        const label = new THREE.Mesh(labelGeo, serviceLabel);
        label.position.set(-faceX * .58, 1.62, side * .823);
        label.rotation.y = side < 0 ? Math.PI : 0;
        rack.add(label);

        for (const dx of [-.28, .28]) {
          for (const y of [.47, 1.45]) {
            put(sideScrew, { x: p.x + x + dx, y, z: p.z + side * .838 }, { x: Math.PI / 2 });
          }
        }
      }

      const base = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.13, 1.72), M.black);
      base.position.y = 0.075;
      rack.add(base);

      for (const z of [-0.668, 0.668]) {
        put(rail, { x: p.x + faceX * 0.965, y: 1.934, z: p.z + z });
        for (let slot = 0; slot < 20; slot++) {
          put(bolt, { x: p.x + faceX * 1.014, y: 0.43 + slot * 0.157, z: p.z + z },
            { z: Math.PI / 2 });
        }
      }

      const fascia = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.235, 1.43), M.steel);
      fascia.position.set(faceX * 0.98, 3.725, 0);
      rack.add(fascia);
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.73, 0.2),
        new THREE.MeshBasicMaterial({ map: plateTex(id, 'SERVER') }));
      plate.position.set(faceX * 1.044, 3.73, faceX * 0.17);
      plate.rotation.y = faceX * Math.PI / 2;
      rack.add(plate);

      for (const z of [-0.77, 0.77]) {
        const grip = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.42, 0.048), M.dark);
        grip.position.set(faceX * 1.059, 1.98, z);
        rack.add(grip);
      }

      const shade = new THREE.Mesh(contactGeo, contact);
      shade.rotation.x = -Math.PI / 2;
      shade.position.set(p.x, 0.008, p.z);
      scene.add(shade);

      for (const z of [-0.432, 0.432]) {
        const grate = new THREE.Mesh(grateGeo, grating);
        grate.rotation.x = -Math.PI / 2;
        grate.position.set(faceX * -3.825, 0.012, p.z + z);
        grate.receiveShadow = true;
        scene.add(grate);
      }
    }
    seal(rail);
    seal(bolt);
    seal(sideScrew);
  }

  /* ── 5. Floor markings ──────────────────────────────────────── */
  function floorKit(scene) {
    // Warnzone vor dem Hallenmund
    var hz = new THREE.Mesh(new THREE.PlaneGeometry(13.2, 1.3), new THREE.MeshStandardMaterial({
      map: hazardTex(), roughness: 0.85, metalness: 0.05, transparent: true, opacity: 0.9
    }));
    hz.rotation.x = -Math.PI / 2;
    hz.position.set(0, 0.014, 24.6);
    scene.add(hz);

    // Gangbeschriftung
    var lab = new THREE.MeshStandardMaterial({ map: signTex('ROW A', '#1d272c', '#697370'), roughness: 0.8 });
    var lab2 = new THREE.MeshStandardMaterial({ map: signTex('ROW B', '#1d272c', '#697370'), roughness: 0.8 });
    for (var z = -20; z <= 20; z += 10) {
      var a = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.9), lab);
      a.rotation.x = -Math.PI / 2;
      a.position.set(-8.6, 0.014, z);
      scene.add(a);
      var b = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.9), lab2);
      b.rotation.x = -Math.PI / 2;
      b.position.set(8.6, 0.014, z);
      scene.add(b);
    }
  }

  /* ── 6. Leben in der Halle: Werkzeugwagen, Kabelrolle ──────── */
  function props(scene) {
    var cart = new THREE.Group();
    var frame = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 0.66), M.steel);
    frame.position.y = 0.9;
    frame.castShadow = true;
    cart.add(frame);
    var shelf = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.05, 0.62), M.steel);
    shelf.position.y = 0.46;
    cart.add(shelf);
    for (var cx = -1; cx <= 1; cx += 2) for (var cz = -1; cz <= 1; cz += 2) {
      var leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.86, 0.05), M.galv);
      leg.position.set(cx * 0.5, 0.44, cz * 0.28);
      cart.add(leg);
      var wh = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 10), M.rubber);
      wh.position.set(cx * 0.5, 0.07, cz * 0.28);
      wh.rotation.z = Math.PI / 2;
      cart.add(wh);
    }
    var box = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.34), M.dark);
    box.position.set(-0.15, 0.99, 0);
    cart.add(box);
    var handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.5, 0.05), M.galv);
    handle.position.set(0.56, 1.16, 0);
    cart.add(handle);
    cart.position.set(9.4, 0, 21.6);
    cart.rotation.y = -0.32;
    scene.add(cart);

    var spool = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 20), M.rubber);
    spool.position.set(-10.6, 0.42, 20.2);
    spool.rotation.z = Math.PI / 2;
    spool.castShadow = true;
    scene.add(spool);
    var spoolFace = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.32, 16), M.amber);
    spoolFace.position.set(-10.6, 0.42, 20.2);
    spoolFace.rotation.z = Math.PI / 2;
    scene.add(spoolFace);
  }

  /* ── Einstieg ──────────────────────────────────────────────── */
  function build(W) {
    var scene = W.scene;
    if (!scene) return false;
    buildMats();
    cableTrays(scene);
    ceilingKit(scene);
    walls(scene, W);
    rackTrim(scene, W);
    floorKit(scene);
    props(scene);
    return true;
  }

  function buildDemoStation(scene, video) {
    const station = new THREE.Group();
    const steel = new THREE.MeshStandardMaterial({ color: 0x394751, metalness: .65, roughness: .47 });
    const bezel = new THREE.MeshStandardMaterial({ color: 0x12191e, metalness: .28, roughness: .65 });
    const status = new THREE.MeshBasicMaterial({ color: 0x53debc });
    function box(width, height, depth, x, y, z, material, edge = 0) {
      const geometry = edge ? HALL_SURFACES.beveledBox(width, height, depth, edge)
        : new THREE.BoxGeometry(width, height, depth);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.receiveShadow = true;
      station.add(mesh);
      return mesh;
    }

    const width = 2.32;
    const height = width * 976 / 1876;
    const screenY = 1.87;
    const frame = new THREE.MeshStandardMaterial({ color: 0x060a0e, metalness: .35, roughness: .63 });
    const deck = new THREE.MeshStandardMaterial({ color: 0x20292e, roughness: .82 });
    const hardware = new THREE.MeshStandardMaterial({ color: 0x38434a, metalness: .65, roughness: .39 });
    box(2.84, .082, 1.18, 0, .922, .24, deck, .022);
    for (const x of [-1.28, 1.28]) {
      for (const z of [-.23, .69]) {
        box(.067, .86, .067, x, .45, z, steel, .009);
        box(.100, .038, .100, x, .022, z, bezel, .009);
      }
      box(.054, .049, .97, x, .25, .23, steel);
    }
    box(.57, .044, .44, 0, .987, -.08, bezel, .016);
    box(.126, .67, .15, 0, 1.329, -.23, hardware, .025);
    box(.30, .26, .12, 0, 1.63, -.173, bezel, .021);
    box(width + .096, height + .105, .13, 0, screenY - .021, -.086, bezel, .022);
    box(width + .036, height + .061, .027, 0, screenY - .016, -.015, frame, .009);
    box(.017, .007, .004, width / 2 - .038, screenY - height / 2 - .027, 0, status, .001);

    box(.71, .032, .251, -.19, .983, .53, bezel, .013);
    const keys = inst(new THREE.BoxGeometry(.036, .014, .031), hardware, 60, station);
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 15; col++) {
        put(keys, { x: -.501 + col * .044, y: 1.005, z: .451 + row * .051 });
      }
    }
    seal(keys);
    const mouse = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), bezel);
    mouse.position.set(.43, .972, .55);
    mouse.scale.set(.073, .052, .115);
    station.add(mouse);

    const texture = new THREE.VideoTexture(video);
    texture.encoding = THREE.sRGBEncoding;
    const display = new THREE.Mesh(new THREE.PlaneGeometry(width, height),
      new THREE.MeshBasicMaterial({ map: texture, toneMapped: false, fog: false }));
    display.position.set(0, screenY, .004);
    station.add(display);
    station.position.set(1.6, 0, -11.8);
    station.visible = false;
    scene.add(station);
    return { station, display, width, height };
  }

  global.DETAIL = { build, buildDemoStation };
})(window);
