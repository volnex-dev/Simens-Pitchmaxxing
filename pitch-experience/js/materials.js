/* Procedural surface maps for the offline data hall. */
(function (global) {
  'use strict';

  function canvas(w, h) {
    const surface = document.createElement('canvas');
    surface.width = w;
    surface.height = h;
    return surface.getContext('2d');
  }

  function texture(ctx, color = true) {
    const map = new THREE.CanvasTexture(ctx.canvas);
    if (color) map.encoding = THREE.sRGBEncoding;
    return map;
  }

  function random(seed) {
    return () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  function floor() {
    const size = 512, tile = 128;
    const color = canvas(size, size);
    const height = canvas(size, size);
    const rough = canvas(size, size);
    const rand = random(412);
    for (let y = 0; y < size; y += tile) {
      for (let x = 0; x < size; x += tile) {
        const tone = 136 + Math.floor(rand() * 16);
        color.fillStyle = 'rgb(' + tone + ',' + (tone + 5) + ',' + (tone + 7) + ')';
        color.fillRect(x, y, tile, tile);
        const stain = color.createRadialGradient(x + tile * .36, y + tile * .47, 3, x + tile * .36, y + tile * .47, tile * .65);
        stain.addColorStop(0, 'rgba(130,117,96,.11)');
        stain.addColorStop(1, 'rgba(130,117,96,0)');
        color.fillStyle = stain;
        color.fillRect(x + 1, y + 1, tile - 2, tile - 2);
        const finish = rough.createLinearGradient(x, y, x + tile, y + tile);
        finish.addColorStop(0, '#b8b8b8');
        finish.addColorStop(.45 + rand() * .2, '#c4c4c4');
        finish.addColorStop(1, '#bcbcbc');
        rough.fillStyle = finish;
        rough.fillRect(x, y, tile, tile);
        height.fillStyle = '#9d9d9d';
        height.fillRect(x, y, tile, tile);
        for (let i = 0; i < 1100; i++) {
          const px = x + rand() * (tile - 2), py = y + rand() * (tile - 2);
          color.fillStyle = rand() < 0.54 ? 'rgba(47,53,58,.13)' : 'rgba(236,233,226,.24)';
          color.fillRect(px, py, 1 + rand() * 2.1, 1 + rand() * 1.25);
        }
        color.fillStyle = 'rgba(255,255,255,.16)';
        color.fillRect(x + 1, y + 1, tile - 2, 1);
        color.fillRect(x + 1, y + 1, 1, tile - 2);
        color.fillStyle = '#535a5c';
        color.fillRect(x, y, tile, 1);
        color.fillRect(x, y, 1, tile);
        height.fillStyle = '#343434';
        height.fillRect(x, y, tile, 1);
        height.fillRect(x, y, 1, tile);
      }
    }
    const maps = { map: texture(color), bumpMap: texture(height, false), roughnessMap: texture(rough, false) };
    for (const map of Object.values(maps)) {
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.repeat.set(10, 18);
    }
    return maps;
  }

  function grille() {
    const ctx = canvas(256, 256);
    const finish = ctx.createLinearGradient(0, 0, 256, 256);
    finish.addColorStop(0, '#a5afb2');
    finish.addColorStop(1, '#707d82');
    ctx.fillStyle = '#4d5a5f';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = finish;
    ctx.fillRect(4, 4, 248, 248);
    for (let y = 17; y < 247; y += 12) {
      for (let x = 16; x < 240; x += 18) {
        ctx.fillStyle = '#c6ced0';
        ctx.fillRect(x, y, 12, 6);
        ctx.fillStyle = '#293037';
        ctx.fillRect(x, y, 12, 4);
      }
    }
    return texture(ctx);
  }

  function serverFace(type) {
    const ctx = canvas(512, 64);
    const rand = random(100 + type);
    const paint = ctx.createLinearGradient(0, 0, 0, 64);
    paint.addColorStop(0, '#788289');
    paint.addColorStop(.13, '#464f54');
    paint.addColorStop(.85, '#2a3237');
    paint.addColorStop(1, '#151b20');
    ctx.fillStyle = paint;
    ctx.fillRect(0, 0, 512, 64);
    for (let i = 0; i < 4000; i++) {
      ctx.fillStyle = rand() > .5 ? 'rgba(191,196,193,.14)' : 'rgba(3,8,12,.15)';
      ctx.fillRect(rand() * 512, rand() * 64, 1 + rand() * 2, 1);
    }
    for (const x of [8, 482]) {
      ctx.fillStyle = '#141c20';
      ctx.fillRect(x, 8, 22, 48);
      ctx.fillStyle = '#687477';
      ctx.fillRect(x + 5, 13, 3, 35);
      screw(ctx, x + 14, 32, 4);
    }

    if (type < 2) {
      const count = type === 0 ? 8 : 4;
      const width = 352 / count;
      for (let i = 0; i < count; i++) {
        const x = 37 + i * width;
        ctx.fillStyle = '#141b1f';
        ctx.fillRect(x, 9, width - 4, 46);
        ctx.fillStyle = '#4e595f';
        ctx.fillRect(x + 2, 12, width - 8, 3);
        ctx.fillRect(x + 7, 44, width - 18, 4);
        ctx.fillStyle = '#76927a';
        ctx.fillRect(x + 4, 20, 3, 7);
        for (let y = 20; y < 40; y += 5) {
          ctx.fillStyle = '#303a3e';
          ctx.fillRect(x + 12, y, width - 23, 2);
        }
      }
    } else if (type === 2) {
      for (let x = 44; x < 377; x += 17) {
        ctx.fillStyle = '#11171b';
        ctx.fillRect(x, 15, 13, 12);
        ctx.fillRect(x, 34, 13, 12);
        ctx.fillStyle = '#929b96';
        ctx.fillRect(x + 3, 23, 7, 2);
        ctx.fillRect(x + 3, 42, 7, 2);
      }
      ctx.fillStyle = '#526c8d';
      ctx.fillRect(49, 3, 124, 5);
    } else {
      for (let x = 74; x < 362; x += 57) {
        ctx.fillStyle = '#111619';
        ctx.beginPath();
        ctx.arc(x, 32, 23, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#637076';
        for (let ring = 7; ring < 24; ring += 5) {
          ctx.beginPath();
          ctx.arc(x, 32, ring, 0, Math.PI * 2);
          ctx.stroke();
        }
        screw(ctx, x, 32, 4);
      }
    }
    ctx.fillStyle = '#111a1e';
    ctx.fillRect(397, 10, 76, 44);
    ctx.fillStyle = '#8d9ba0';
    ctx.font = '10px monospace';
    ctx.fillText(['STORAGE', 'COMPUTE', 'SWITCH', 'FAN UNIT'][type], 403, 25);
    ctx.strokeStyle = '#7d8e92';
    ctx.strokeRect(404, 35, 9, 9);
    ctx.fillStyle = '#586467';
    ctx.fillRect(420, 36, 22, 7);
    return { map: texture(ctx), bumpMap: texture(ctx, false) };
  }

  function screw(ctx, x, y, r) {
    ctx.fillStyle = '#8c979b';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#232a2d';
    ctx.fillRect(x - r * .65, y - 1, r * 1.3, 2);
  }

  function contactShadow() {
    const ctx = canvas(64, 64);
    const shade = ctx.createRadialGradient(32, 32, 8, 32, 32, 32);
    shade.addColorStop(0, 'rgba(0,0,0,0.48)');
    shade.addColorStop(0.45, 'rgba(0,0,0,0.27)');
    shade.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 64, 64);
    return texture(ctx);
  }

  function coatedMetal() {
    const ctx = canvas(256, 256);
    const rand = random(729);
    const image = ctx.createImageData(256, 256);
    for (let i = 0; i < image.data.length; i += 4) {
      const n = 203 + rand() * 43;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = n;
      image.data[i + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
    const bumpMap = texture(ctx, false);
    bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(2, 4);
    return { roughnessMap: bumpMap, bumpMap };
  }

  function cabinetDoor() {
    const paint = canvas(256, 512);
    const relief = canvas(256, 512);
    const finish = paint.createLinearGradient(0, 0, 70, 512);
    finish.addColorStop(0, '#bac0c3');
    finish.addColorStop(.38, '#a6adb0');
    finish.addColorStop(1, '#858b8e');
    paint.fillStyle = finish;
    paint.fillRect(0, 0, 256, 512);
    relief.fillStyle = '#808080';
    relief.fillRect(0, 0, 256, 512);
    for (const x of [32, 208]) {
      for (const ctx of [paint, relief]) {
        const inset = ctx.createLinearGradient(x, 0, x + 14, 0);
        inset.addColorStop(0, '#888e91');
        inset.addColorStop(.22, '#646a6c');
        inset.addColorStop(.72, '#92999b');
        inset.addColorStop(1, '#adb3b4');
        ctx.fillStyle = inset;
        ctx.beginPath();
        ctx.roundRect(x, 29, 14, 262, 7);
        ctx.fill();
      }
    }
    for (const x of [12, 244]) for (const y of [13, 499]) screw(paint, x, y, 2.5);
    return { map: texture(paint), bumpMap: texture(relief, false) };
  }

  function wallPanels() {
    const c = canvas(512, 512);
    const relief = canvas(512, 512);
    relief.fillStyle = '#999';
    relief.fillRect(0, 0, 512, 512);
    const light = c.createRadialGradient(262, -80, 16, 245, 70, 494);
    light.addColorStop(0, '#dce1e1');
    light.addColorStop(.48, '#afb7b9');
    light.addColorStop(1, '#788489');
    c.fillStyle = light;
    c.fillRect(0, 0, 512, 512);
    for (let x = 0; x < 512; x += 128) {
      c.fillStyle = '#505a60';
      c.fillRect(x, 0, 2, 512);
      c.fillStyle = 'rgba(236,240,240,.25)';
      c.fillRect(x + 2, 0, 2, 512);
      relief.fillStyle = '#444';
      relief.fillRect(x, 0, 2, 512);
      for (const y of [26, 238, 480]) {
        screw(c, x + 10, y, 2);
        screw(c, x + 118, y, 2);
      }
      for (let y = 65; y < 118; y += 6) {
        c.fillStyle = '#515e64';
        c.fillRect(x + 18, y, 92, 2);
        relief.fillRect(x + 18, y, 92, 2);
      }
    }
    c.fillStyle = '#515b60';
    c.fillRect(0, 401, 512, 3);
    c.fillStyle = '#343d41';
    c.fillRect(0, 489, 512, 23);
    const maps = {map: texture(c), bumpMap: texture(relief, false)};
    for (const map of Object.values(maps)) {
      map.wrapS = THREE.RepeatWrapping;
      map.repeat.x = 7;
    }
    return maps;
  }

  function ceiling() {
    // One eight-metre service bay. The recess, gasket and diffuser share
    // the same surface and filter together down to a single distant pixel.
    const face = canvas(2048, 512);
    const emission = canvas(2048, 512);
    emission.fillStyle = '#000';
    emission.fillRect(0, 0, 2048, 512);
    face.fillStyle = '#666d70';
    face.fillRect(0, 0, 2048, 512);
    for (let x = 0; x < 2048; x += 128) {
      for (let y = 0; y < 512; y += 128) {
        const paint = face.createLinearGradient(x, y, x + 32, y + 128);
        paint.addColorStop(0, '#9fa5a5');
        paint.addColorStop(.08, '#aaaead');
        paint.addColorStop(1, '#959b9c');
        face.fillStyle = paint;
        face.fillRect(x + 1, y + 1, 126, 126);
      }
    }
    for (const x of [448, 864, 1184, 1600]) {
      const y = 256;
      const spill = face.createRadialGradient(x, y, 15, x, y, 180);
      spill.addColorStop(0, 'rgba(255,246,225,.42)');
      spill.addColorStop(1, 'rgba(255,246,225,0)');
      face.fillStyle = spill;
      face.fillRect(x-180, y-180, 360, 360);
      face.fillStyle = '#465058';
      face.fillRect(x-22, y-114, 44, 228);
      face.fillStyle = '#c2c6c4';
      face.fillRect(x-19, y-111, 38, 222);
      const lens = emission.createLinearGradient(x-16, 0, x+16, 0);
      lens.addColorStop(0, '#a2afb3');
      lens.addColorStop(.22, '#f1eee5');
      lens.addColorStop(.78, '#f1eee5');
      lens.addColorStop(1, '#a2afb3');
      emission.fillStyle = lens;
      emission.fillRect(x-16, y-108, 32, 216);
    }
    const maps = { map: texture(face), emissiveMap: texture(emission) };
    for (const map of Object.values(maps)) {
      map.wrapT = THREE.RepeatWrapping;
      map.repeat.y = 7.75;
    }
    return maps;
  }

  function beveledBox(width, height, depth, bevel) {
    const x = width / 2 - bevel, y = height / 2 - bevel;
    const section = new THREE.Shape();
    section.moveTo(-x, -y);
    section.lineTo(x, -y);
    section.lineTo(x, y);
    section.lineTo(-x, y);
    section.closePath();
    const box = new THREE.ExtrudeGeometry(section, {
      depth: depth - 2 * bevel, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, steps: 1
    });
    box.translate(0, 0, -depth / 2 + bevel);
    return box;
  }

  global.HALL_SURFACES = { floor, grille, serverFace, contactShadow, coatedMetal, cabinetDoor, wallPanels, ceiling, beveledBox };
})(window);

