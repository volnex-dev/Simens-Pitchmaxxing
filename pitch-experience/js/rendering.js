/* A reduced-resolution reflection camera for the raised floor. */
(function (global) {
  'use strict';

  function createFloorReflection(floor) {
    const target = new THREE.WebGLRenderTarget(1, 1, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      stencilBuffer: false
    });
    const camera = new THREE.PerspectiveCamera();
    const projector = new THREE.Matrix4();
    const screen = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
    const clip = new THREE.Plane();
    const q = new THREE.Vector4();
    const plane = new THREE.Vector4();
    const direction = new THREE.Vector3();
    const look = new THREE.Vector3();
    const up = new THREE.Vector3();
    const floorNormal = new THREE.Vector3(0, 1, 0);
    const strength = { value: 0 };
    const texel = new THREE.Vector2(1, 1);

    floor.material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, {
        uFloorReflection: { value: target.texture },
        uFloorProjector: { value: projector },
        uFloorTexel: { value: texel },
        uFloorReflectionStrength: strength
      });
      shader.vertexShader = 'uniform mat4 uFloorProjector;\nvarying vec4 vFloorProject;\n' +
        shader.vertexShader.replace('#include <project_vertex>',
          '#include <project_vertex>\nvFloorProject = uFloorProjector * modelMatrix * vec4(transformed, 1.0);');
      shader.fragmentShader = [
        'uniform sampler2D uFloorReflection;',
        'uniform vec2 uFloorTexel;',
        'uniform float uFloorReflectionStrength;',
        'varying vec4 vFloorProject;'
      ].join('\n') + '\n' + shader.fragmentShader.replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', [
        'if (uFloorReflectionStrength > 0.0 && vFloorProject.w > 0.0) {',
        '  vec2 uv = vFloorProject.xy / vFloorProject.w;',
        '  vec2 margin = smoothstep(vec2(0.005), vec2(0.045), uv) *',
        '    (1.0 - smoothstep(vec2(0.955), vec2(0.995), uv));',
        '  float grazing = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.8);',
        '  vec2 stepUV = uFloorTexel * (1.4 + 2.2 * roughnessFactor + grazing * 0.8);',
        '  vec3 gloss = texture2D(uFloorReflection, uv).rgb * 0.36;',
        '  gloss += (texture2D(uFloorReflection, uv + vec2(stepUV.x, 0.0)).rgb',
        '    + texture2D(uFloorReflection, uv - vec2(stepUV.x, 0.0)).rgb',
        '    + texture2D(uFloorReflection, uv + vec2(0.0, stepUV.y)).rgb',
        '    + texture2D(uFloorReflection, uv - vec2(0.0, stepUV.y)).rgb) * 0.16;',
        '  float weight = (0.14 + 0.86 * grazing) * margin.x * margin.y * uFloorReflectionStrength;',
        '  outgoingLight = mix(outgoingLight, gloss * vec3(0.88, 0.95, 1.0), weight);',
        '}',
        'gl_FragColor = vec4( outgoingLight, diffuseColor.a );'
      ].join('\n'));
    };

    function resize(width, height, quality) {
      const factor = quality === 2 ? Math.min(.48, 740 / width) : Math.min(.34, 500 / width);
      const w = Math.max(2, Math.round(width * factor));
      const h = Math.max(2, Math.round(height * factor));
      target.setSize(w, h);
      texel.set(1 / w, 1 / h);
      strength.value = quality === 0 ? 0 : .39;
    }

    function render(renderer, scene, view) {
      if (!strength.value || view.position.y <= 0.08) return;

      view.updateMatrixWorld();
      view.getWorldDirection(direction).reflect(floorNormal);
      up.set(0, 1, 0).transformDirection(view.matrixWorld).reflect(floorNormal);
      camera.position.copy(view.position).reflect(floorNormal);
      camera.up.copy(up);
      camera.lookAt(look.copy(camera.position).add(direction));
      camera.near = view.near;
      camera.far = view.far;
      camera.updateMatrixWorld();
      camera.projectionMatrix.copy(view.projectionMatrix);
      projector.copy(screen).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);

      // Clip the reflected view to the top side of the floor.
      clip.set(floorNormal, -0.025).applyMatrix4(camera.matrixWorldInverse);
      plane.set(clip.normal.x, clip.normal.y, clip.normal.z, clip.constant);
      const p = camera.projectionMatrix.elements;
      q.set((Math.sign(plane.x) + p[8]) / p[0], (Math.sign(plane.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
      plane.multiplyScalar(2 / plane.dot(q));
      p[2] = plane.x;
      p[6] = plane.y;
      p[10] = plane.z + 1 - 0.002;
      p[14] = plane.w;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

      const previousTarget = renderer.getRenderTarget();
      const previousShadowUpdate = renderer.shadowMap.needsUpdate;
      floor.visible = false;
      renderer.shadowMap.needsUpdate = false;
      try {
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
      } finally {
        renderer.setRenderTarget(previousTarget);
        renderer.shadowMap.needsUpdate = previousShadowUpdate;
        floor.visible = true;
      }
    }

    return { resize, render };
  }


  function createRackFire(center, uniforms) {
    const size = new THREE.Vector3(1.41, 5.75, 2.28);
    const position = new THREE.Vector3(center.x - 1.655, 3.515, center.z);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        ...uniforms,
        uOrigin: { value: position },
        uVolumeSize: { value: size }
      },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        varying vec3 vLocalPosition;
        uniform vec3 uVolumeSize;
        void main() {
          vLocalPosition = position / uVolumeSize;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vLocalPosition;
        uniform float uTime, uLevel, uSmoke;
        uniform int uSteps;
        uniform vec3 uOrigin, uVolumeSize;

        float hash(vec3 p) {
          p = fract(p * .3183099 + vec3(.13, .47, .71)) * 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }
        float noise(vec3 p) {
          vec3 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x),
              mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
              mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
            f.z);
        }

        // Transport the small-scale flame wrinkles with the rising plume.
        vec4 sampleRack(vec3 local) {
          float air = (.5 - local.x) * uVolumeSize.x;
          float y = (local.y + .5) * uVolumeSize.y + .64;
          float z = local.z * uVolumeSize.z;
          float h = max(0.0, y - 1.04);
          float rise = smoothstep(.04, 1.5, h);
          vec3 flow = vec3(air * 2.5, h * 2.75 - uTime * 3.0, z * 3.3);
          float roll = noise(flow);
          float crossRoll = noise(flow * .79 + vec3(6.0, 2.3, 9.0));
          vec3 warped = flow + vec3(crossRoll - .5, .0, roll - .5) * (.7 + rise);
          float curl = noise(warped * vec3(3.10, 1.49, 3.14));
          float grain = noise(warped * vec3(7.4, 3.4, 7.9) + vec3(8.0, 1.0, 2.5));
          float ridges = 1.0 - abs(grain * 2.0 - 1.0);
          float folds = (curl - .5) * .36 + (ridges - .58) * .105;

          float start = smoothstep(.012, .105, uLevel);
          float extent = mix(.07, 2.02, pow(uLevel, .74));
          float reach = 1.0 - exp(-h * 2.8);
          float axis = .042 + reach * (.126 + uLevel * .107) + (crossRoll - .5) * reach * .18;
          float lateral = (roll - .5) * reach * .57 - h * .058;
          float radius = mix(.065, .211, reach) * mix(.61, 1.0, uLevel) * (1.0 - .20 * smoothstep(.50, 1.85, h));
          float heightCut = smoothstep(extent * .60, extent + .16, h)
            * (.54 + .32 * curl);
          float neck = (roll - .5) * reach * .26 + folds * (.37 + .63 * reach);
          float a = radius - length(vec2((air - axis) * 1.32, z + .205 - lateral));
          float b = radius * .77 - length(vec2((air - axis + .04) * 1.55, z - .17 - lateral));
          b -= .28 * (1.0 - smoothstep(.045,.18,h));
          float envelope = max(a,b) + neck - heightCut;
          float reaction = smoothstep(-.055,.036,envelope) * (1.0 - smoothstep(.05,.188,envelope));
          float root = 1.0 - smoothstep(.045,.38,h);
          float pilot = smoothstep(-.043,.072,envelope) * root;
          float ventGate = smoothstep(1.017,1.085,y) * smoothstep(.001,.027,air);
          float flame = (reaction * (.28 + smoothstep(.26,.72,grain) * .76) + pilot * .55) * ventGate * start;
          float temperature = clamp(.40 + (curl - .5) * .54 + (grain - .5) * .25
            + pilot * .54 - h * .125, 0.0, 1.0);
          vec3 hot = mix(vec3(.44,.018,.002), vec3(1.56,.27,.012), smoothstep(.10,.61,temperature));
          hot = mix(hot, vec3(3.1,1.66,.59), smoothstep(.49,.93,temperature));

          float loft = smoothstep(.20, 2.44, h);
          float smokePuff = noise(flow * vec3(.64,.71,.64) + vec3(8.0, uTime * 1.0, .0));
          float smokeAir = .126 + loft * .53 + (smokePuff - .5) * loft * .49;
          float smokeZ = -.12 - loft * .29 + (roll - .5) * (.3 + loft * .6);
          float crossSection = length(vec2((air - smokeAir) * .90, (z - smokeZ) * .68));
          float cloud = .101 + loft * .44 - crossSection + (roll - .49) * .26 + folds * .52;
          float limit = 1.0 - smoothstep(.39,.50,max(abs(local.x),abs(local.z)));
          float plume = smoothstep(-.10,.24,cloud) * smoothstep(.28, .88, h)
            * (1.0 - smoothstep(3.40,4.94,h)) * limit * uSmoke;
          float litSmoke = (1.0 - smoothstep(.65,1.90,h)) * uLevel * smoothstep(-.04,.11,envelope + .06);
          vec3 sootColor = mix(vec3(.031,.034,.040) + grain * .013, vec3(.22,.094,.032), litSmoke * .62);
          float combustion = flame * (12.5 + 3.8 * root);
          float smoke = plume * (.65 + smokePuff * 2.24) * (1.0 - min(flame, .93));
          float density = combustion + smoke;
          return vec4((hot * combustion + sootColor * smoke) / max(density,.00001), density);
        }

        void main() {
          vec3 eye = (cameraPosition - uOrigin) / uVolumeSize;
          vec3 ray = normalize(vLocalPosition - eye);
          vec3 inv = mix(vec3(-1.0), vec3(1.0), step(vec3(0.0), ray)) / max(abs(ray), vec3(.00001));
          vec3 a = (-.5 - eye) * inv;
          vec3 b = (.5 - eye) * inv;
          vec3 nearHit = min(a,b), farHit = max(a,b);
          float entry = max(max(nearHit.x,nearHit.y),max(nearHit.z,0.0));
          float exit = min(min(farHit.x,farHit.y),farHit.z);
          float spacing = max(0.0, exit - entry) / float(uSteps);
          float physicalStep = length(ray * uVolumeSize) * spacing;
          float jitter = hash(vec3(floor(gl_FragCoord.xy), 4.0));
          vec3 p = eye + ray * (entry + spacing * (.46 + jitter * .08));
          vec4 integrated = vec4(0.0);
          for (int i = 0; i < 44; i++) {
            if (i >= uSteps) break;
            vec4 medium = sampleRack(p);
            float alpha = 1.0 - exp(-medium.a * physicalStep);
            float weight = (1.0 - integrated.a) * alpha;
            integrated += vec4(medium.rgb * weight, weight);
            if (integrated.a > .992) break;
            p += ray * spacing;
          }
          if (integrated.a < .005) discard;
          gl_FragColor = vec4(integrated.rgb / integrated.a, integrated.a);
          #include <tonemapping_fragment>
          #include <encodings_fragment>
        }

      `
    });
    const volume = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), material);
    volume.position.copy(position);
    volume.renderOrder = 3;
    const effects = new THREE.Group();
    effects.add(createScorchedModules(center, uniforms), volume);
    effects.visible = false;
    return effects;
  }



  function createScorchedModules(center, uniforms) {
    const material = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        varying vec2 vUv;

        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        uniform float uTime, uLevel, uSmoke;

        void main() {
          float z = (vUv.x - .5) * 1.14;
          float y = vUv.y * 1.39 + .82;
          float drift = sin(y * 9.0 + sin(z * 36.0)) * .046;
          vec2 stain = vec2((z + .11 + drift) * 2.72, (y - 1.45) * 1.49);
          float ash = (1.0 - smoothstep(.30, 1.0, length(stain)))
            * (.80 + .20 * sin(y * 28.0 + sin(z * 31.0) * 2.5)) * uSmoke * .60;
          float ventBand = 1.0 - smoothstep(.008, .031, abs(y - 1.052));
          float grateGap = smoothstep(.13, .34, abs(fract((z + .51) * 61.0) - .5));
          float sourceOffset = (z + .185) * 4.8;
          float sourceSide = exp(-sourceOffset * sourceOffset);
          float flutter = .70 + .22 * sin(uTime * 14.6 + z * 36.0) + .08 * sin(uTime * 25.0);
          float orange = sourceSide * ventBand * (1.0 - grateGap)
            * (.2 + .8 * flutter) * clamp(uLevel * 1.8 + uSmoke * .22, 0.0, 1.0);
          gl_FragColor = vec4(mix(vec3(.009,.008,.008), vec3(1.0,.25,.024), orange),
            min(.92, ash + orange * .80));
          #include <encodings_fragment>
        }
      `
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 1.39), material);
    material.polygonOffset = true;
    material.polygonOffsetFactor = -1;
    material.polygonOffsetUnits = -2;
    mesh.position.set(center.x - .940, 1.515, center.z);
    mesh.rotation.y = -Math.PI / 2;
    mesh.renderOrder = 1;
    return mesh;
  }



  function createOcclusionPass(camera) {
    return new THREE.ShaderPass({
      uniforms: {
        tDiffuse: { value: null }, tDepth: { value: null },
        pixel: { value: new THREE.Vector2() },
        projection: { value: camera.projectionMatrix },
        inverseProjection: { value: camera.projectionMatrixInverse },
        cameraToWorld: { value: camera.matrixWorld }
      },
      vertexShader: THREE.GammaCorrectionShader.vertexShader,
      fragmentShader: `
        uniform sampler2D tDiffuse, tDepth;
        uniform vec2 pixel;
        uniform mat4 projection, inverseProjection, cameraToWorld;
        varying vec2 vUv;
        vec3 viewPoint(vec2 uv) {
          vec4 pos = inverseProjection * vec4(uv * 2.0 - 1.0, texture2D(tDepth,uv).r * 2.0 - 1.0, 1.0);
          return pos.xyz / pos.w;
        }
        void main() {
          vec4 color = texture2D(tDiffuse,vUv);
          vec3 p = viewPoint(vUv);
          float heightFade = 1.0 - smoothstep(5.4, 6.0, (cameraToWorld * vec4(p, 1.0)).y);
          if (heightFade <= .001) {
            gl_FragColor = color;
            return;
          }
          vec3 dx = viewPoint(vUv + vec2(pixel.x,0)) - p;
          vec3 dx2 = p - viewPoint(vUv - vec2(pixel.x,0));
          vec3 dy = viewPoint(vUv + vec2(0,pixel.y)) - p;
          vec3 dy2 = p - viewPoint(vUv - vec2(0,pixel.y));
          vec3 n = cross(abs(dx.z)<abs(dx2.z)?dx:dx2,abs(dy.z)<abs(dy2.z)?dy:dy2);
          n /= max(length(n),.000001);
          vec2 spread = vec2(projection[0][0],projection[1][1]) * .24 / max(-p.z,.3);
          float shade = 0.0;
          for(int i=0;i<12;i++) {
            float k = float(i)+.5;
            float a = k * 2.39996;
            vec2 uv = clamp(vUv + vec2(cos(a),sin(a)) * spread * sqrt(k/12.0),pixel,1.0-pixel);
            vec3 d = viewPoint(uv)-p;
            float dist = length(d);
            shade += max(dot(n,d)/max(dist,.0001)-.075,0.0) * (1.0-smoothstep(.10,.62,dist));
          }
          gl_FragColor = vec4(color.rgb * (1.0 - heightFade * min(.36,shade*.091)),color.a);
        }
      `
    });
  }


  function createColorPass() {
    const gamma = THREE.GammaCorrectionShader;
    return new THREE.ShaderPass({
      uniforms: gamma.uniforms,
      vertexShader: gamma.vertexShader,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        varying vec2 vUv;

        void main() {
          vec4 displayColor = LinearTosRGB(texture2D(tDiffuse, vUv));
          vec3 rgb = clamp(displayColor.rgb, 0.0, 1.0);
          float luma = dot(rgb, vec3(.2126, .7152, .0722));
          float shadows = 1.0 - smoothstep(.06, .64, luma);
          vec3 contrast = rgb * rgb * (3.0 - 2.0 * rgb);
          rgb = mix(rgb, contrast, .19);
          rgb *= mix(vec3(1.015, 1.007, .994), vec3(.934, .978, 1.052), shadows);
          gl_FragColor = vec4(rgb, displayColor.a);
        }
      `
    });
  }

  global.HALL_RENDERING = { createFloorReflection, createRackFire, createColorPass, createOcclusionPass };
})(window);

